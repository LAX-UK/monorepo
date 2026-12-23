import type { Database } from "@auction/db";
import {
  shopDispute,
  shopPayeeCompliance,
  shopPayeeConnectAccount,
  shopPayoutRefundAdjustment,
  shopRefund,
} from "@auction/db/schema";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ShopConnectGateway } from "../application/ports/shop-connect.gateway.js";
import { createRefundWorld } from "../test-support/refund-world.js";
import type { RefundWorld } from "../test-support/refund-world.js";
import { integrationSuffix, requireDefined } from "../test-support/shop-fixtures.js";
import {
  createShopDb,
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../test-support/shop-integration-setup.js";
import { createDrizzleShopPayeeConnectAccountRepository } from "./drizzle-shop-payee-connect-account.repository.js";
import { createDrizzleShopUnitOfWork } from "./drizzle-shop-transaction-effects.js";
import { createMarkPayoutPaidHandler } from "./handlers/admin/mark-payout-paid.handler.js";
import { createRunConnectPayoutTransfersHandler } from "./handlers/scheduler/run-connect-payout-transfers.handler.js";
import { createRunPayoutEligibilityHandler } from "./handlers/scheduler/run-payout-eligibility.handler.js";
import { createDrizzlePayoutWriter } from "./phase/drizzle-payout.writer.js";
import { reconcileRefundAdjustments } from "./refund-adjustments.js";

const PLATFORM = "bid_sandbox";

/*
 * Every path that moves a payout towards the artist stops while a refund adjustment is waiting,
 * failed or to review: the automatic due check, the Stripe Connect transfer, marking paid in
 * LAX Admin, the writer behind the older admin route and `shop-ops payout mark-paid` (which calls
 * the same mark-paid handler). The print swap keeps the hold with the payout.
 */
describe.skipIf(!hasShopIntegrationDb)(
  "the refund guard on every release path (integration)",
  () => {
    let ownerPool!: pg.Pool;
    let shopPool!: pg.Pool;
    let db!: Database;

    beforeAll(async () => {
      ({ ownerPool, shopPool } = await setupShopIntegrationPools());
      db = createShopDb(shopPool);
    });

    afterAll(async () => {
      await Promise.allSettled([ownerPool.end(), shopPool.end()]);
    });

    function gateway(): ShopConnectGateway {
      return {
        createAccount: vi.fn(async () => ({ stripeAccountId: "acct_unused" })),
        retrieveAccountFlags: vi.fn(),
        createOnboardingLink: vi.fn(async () => ({
          url: "https://connect.stripe.test",
          expiresAt: new Date(0),
        })),
        createAccountSession: vi.fn(async () => "secret"),
        createTransfer: vi.fn(async () => ({ transferId: `tr_${integrationSuffix("tr")}` })),
      };
    }

    const transferRunner = (connect: ShopConnectGateway) =>
      createRunConnectPayoutTransfersHandler({
        db,
        uow: createDrizzleShopUnitOfWork(db, "off"),
        accounts: createDrizzleShopPayeeConnectAccountRepository(db, PLATFORM),
        gateway: connect,
        platformKey: PLATFORM,
        batchSize: 500,
      });

    const markPaid = (payoutId: string) =>
      createMarkPayoutPaidHandler({ uow: createDrizzleShopUnitOfWork(db, "off") })({
        payoutId,
        paidReference: "manual-ref",
        actorSubjectId: "staff-1",
        idempotencyKey: `paid-${integrationSuffix("k")}`,
      });

    /** A refund on its way (or in review) on the payout's item: stages the hold. */
    async function holdForRefund(
      world: RefundWorld,
      status: "waiting_for_refund" | "refund_failed" | "to_review",
    ) {
      const refundStatus = {
        waiting_for_refund: "pending",
        refund_failed: "failed",
        to_review: "succeeded",
      } as const;
      const [refund] = await db
        .insert(shopRefund)
        .values({
          orderId: world.orderId,
          orderLineId: world.lineId,
          amountPence: 1_000,
          status: refundStatus[status],
          purpose: "item",
          source: "admin",
          stripeRefundId: `re_${integrationSuffix("guard")}`,
          idempotencyKey: `guard-${integrationSuffix("r")}`,
          requestedBySubjectId: "staff-1",
        })
        .returning({ id: shopRefund.id });
      const refundId = requireDefined(refund?.id, "refund");
      await db.transaction(async (tx) => reconcileRefundAdjustments(tx as Database, refundId));
      expect((await world.adjustmentFor(refundId))?.status).toBe(status);
      return refundId;
    }

    /** What finance's review does to the hold: the adjustment is confirmed. */
    async function review(refundId: string) {
      await db
        .update(shopPayoutRefundAdjustment)
        .set({
          status: "reviewed",
          artistPence: 0,
          deliveryPence: 0,
          goodwillPence: 1_000,
          reviewedBySubjectId: "finance-1",
          reviewedAt: new Date(),
        })
        .where(eq(shopPayoutRefundAdjustment.refundId, refundId));
    }

    async function readyAccount(world: RefundWorld) {
      await db.insert(shopPayeeConnectAccount).values({
        partyId: world.ownerPartyId,
        stripePlatformKey: PLATFORM,
        stripeConnectAccountId: `acct_${integrationSuffix("ready")}`,
        chargesEnabled: false,
        payoutsEnabled: true,
        requirementsCurrentlyDue: [],
      });
    }

    describe.each(["waiting_for_refund", "refund_failed", "to_review"] as const)(
      "while an adjustment is %s",
      (state) => {
        it("does not make the payout due", async () => {
          const world = await createRefundWorld(db, `guard-eligibility-${state}`, {
            payoutStatus: "pending_refund_period",
          });
          await db
            .insert(shopPayeeCompliance)
            .values({ partyId: world.ownerPartyId, status: "not_required" });
          const refundId = await holdForRefund(world, state);

          await createRunPayoutEligibilityHandler(db)(new Date());
          expect((await world.payout()).status).toBe("pending_refund_period");

          await review(refundId);
          await createRunPayoutEligibilityHandler(db)(new Date());
          expect((await world.payout()).status).toBe("due");
        });

        it("does not send the payout by Stripe Connect", async () => {
          const world = await createRefundWorld(db, `guard-connect-${state}`);
          await readyAccount(world);
          const refundId = await holdForRefund(world, state);
          const connect = gateway();

          await transferRunner(connect)();
          expect(connect.createTransfer).not.toHaveBeenCalled();
          expect((await world.payout()).status).toBe("due");

          await review(refundId);
          await transferRunner(connect)();
          expect(connect.createTransfer).toHaveBeenCalledTimes(1);
          expect((await world.payout()).status).toBe("paid");
        });

        it("refuses to mark the payout paid in LAX Admin, and the same handler is what shop-ops calls", async () => {
          const world = await createRefundWorld(db, `guard-manual-${state}`);
          const refundId = await holdForRefund(world, state);

          const error = await markPaid(world.payoutId).catch((caught: unknown) => caught);
          expect(error).toMatchObject({ code: SHOP_API_ERROR_CODES.CONFLICT });
          expect((await world.payout()).status).toBe("due");

          await review(refundId);
          await markPaid(world.payoutId);
          expect((await world.payout()).status).toBe("paid");
        });

        it("refuses to mark the payout paid through the older admin writer", async () => {
          const world = await createRefundWorld(db, `guard-writer-${state}`);
          const refundId = await holdForRefund(world, state);
          const writer = createDrizzlePayoutWriter(db);
          const command = {
            payoutId: world.payoutId,
            paidReference: "ref",
            actorSubjectId: "staff-1",
          };

          await expect(writer.markPaid(command)).rejects.toMatchObject({
            code: SHOP_API_ERROR_CODES.CONFLICT,
          });
          expect((await world.payout()).status).toBe("due");

          await review(refundId);
          await writer.markPaid(command);
          expect((await world.payout()).status).toBe("paid");
        });
      },
    );

    it("a void adjustment holds nothing", async () => {
      const world = await createRefundWorld(db, "guard-void");
      const refundId = await holdForRefund(world, "waiting_for_refund");
      await db
        .update(shopPayoutRefundAdjustment)
        .set({ status: "void" })
        .where(eq(shopPayoutRefundAdjustment.refundId, refundId));

      await markPaid(world.payoutId);
      expect((await world.payout()).status).toBe("paid");
    });

    describe("a dispute and a refund hold together", () => {
      it("both must clear before the payout can be marked paid", async () => {
        const world = await createRefundWorld(db, "guard-both");
        const refundId = await holdForRefund(world, "to_review");
        await db.insert(shopDispute).values({
          orderId: world.orderId,
          stripeDisputeId: `dp_${world.suffix}`,
          amountPence: 100,
        });

        // The refund is reviewed, but the dispute is still open.
        await review(refundId);
        await expect(markPaid(world.payoutId)).rejects.toMatchObject({
          code: SHOP_API_ERROR_CODES.CONFLICT,
        });

        // The dispute is won, but a new refund is in review.
        await db
          .update(shopDispute)
          .set({ status: "won", closedAt: new Date() })
          .where(eq(shopDispute.orderId, world.orderId));
        const second = await holdForRefund(world, "to_review");
        await expect(markPaid(world.payoutId)).rejects.toMatchObject({
          code: SHOP_API_ERROR_CODES.CONFLICT,
        });

        await review(second);
        await markPaid(world.payoutId);
        expect((await world.payout()).status).toBe("paid");
      });

      it("a dispute Stripe closed for review keeps holding after the refund is reviewed", async () => {
        const world = await createRefundWorld(db, "guard-dispute-review");
        const refundId = await holdForRefund(world, "to_review");
        await review(refundId);
        await db.insert(shopDispute).values({
          orderId: world.orderId,
          stripeDisputeId: `dp_${world.suffix}`,
          amountPence: 100,
          status: "opened",
          closedAt: new Date(),
        });

        await expect(markPaid(world.payoutId)).rejects.toMatchObject({
          code: SHOP_API_ERROR_CODES.CONFLICT,
        });
      });
    });
  },
);
