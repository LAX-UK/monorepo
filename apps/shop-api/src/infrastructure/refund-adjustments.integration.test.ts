import type { Database } from "@auction/db";
import {
  emailOutbox,
  shopAdminAudit,
  shopEdition,
  shopFulfilment,
  shopOrder,
  shopOrderLine,
  shopParty,
  shopPayeeCompliance,
  shopPayoutLedger,
  shopPayoutRefundAdjustment,
  shopRefund,
  shopUserProfile,
} from "@auction/db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PaymentRefundGateway } from "../application/ports/payment-refund.gateway.js";
import {
  DELIVERY_PENCE,
  ITEM_PENCE,
  type RefundWorld,
  createRefundWorld,
} from "../test-support/refund-world.js";
import { requireDefined } from "../test-support/shop-fixtures.js";
import {
  createShopDb,
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../test-support/shop-integration-setup.js";
import { createDrizzleShopUnitOfWork } from "./drizzle-shop-transaction-effects.js";
import { createMarkRefundSettledOutsideHandler } from "./handlers/admin/mark-refund-settled-outside.handler.js";
import { createRequestRefundHandler } from "./handlers/admin/request-refund.handler.js";
import { createRetryRefundHandler } from "./handlers/admin/retry-refund.handler.js";
import { createRunPayoutEligibilityHandler } from "./handlers/scheduler/run-payout-eligibility.handler.js";
import { completeRefundFromWebhook } from "./handlers/webhooks/complete-refund.handler.js";
import { handleStripeDisputeWebhook } from "./handlers/webhooks/stripe-dispute.handler.js";
import { createDrizzleFulfilmentWriter } from "./phase/drizzle-fulfilment.writer.js";
import { createDrizzlePackLineStore } from "./print-fulfilment/drizzle-pack-line.store.js";
import { createDrizzlePrintSwapStore } from "./print-fulfilment/drizzle-print-swap.store.js";
import {
  adoptRefundsInProgress,
  recomputePayoutRefunded,
  reconcileRefundAdjustments,
} from "./refund-adjustments.js";

const ACTOR = "staff-refund-settlement-test";

type Purpose = "item" | "delivery" | "goodwill" | "whole_order" | "not_stated" | "frame";

describe.skipIf(!hasShopIntegrationDb)(
  "refund adjustments follow their refund (integration)",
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

    const uow = () => createDrizzleShopUnitOfWork(db, "off");

    /** A refund requested through LAX Admin, waiting to be sent. */
    async function request(
      world: RefundWorld,
      input: {
        amountPence: number;
        purpose?: Purpose;
        onLine?: boolean;
        reason?: "goodwill";
      },
    ) {
      const result = await createRequestRefundHandler({ uow: uow() })({
        orderId: world.orderId,
        amountPence: input.amountPence,
        actorSubjectId: ACTOR,
        idempotencyKey: `req-${world.nextEventId()}`,
        ...(input.onLine === false ? {} : { orderLineId: world.lineId }),
        ...(input.purpose ? { purpose: input.purpose } : {}),
        ...(input.reason ? { reason: input.reason } : {}),
      });
      // The refund has been sent to Stripe, so the submission job does not pick it up and send it
      // from this shared database during another test's run.
      await markSent(result.refundId);
      return result.refundId;
    }

    const markSent = (refundId: string) =>
      db
        .update(shopRefund)
        .set({ stripeRefundId: `re_${refundId}`, submittedAt: new Date() })
        .where(eq(shopRefund.id, refundId));

    /** What Stripe tells us about a refund, as the webhook receives it. */
    async function stripe(
      world: RefundWorld,
      refundId: string,
      status: "succeeded" | "failed" | "pending" | "cancelled",
      options: { eventId?: string; amountPence?: number } = {},
    ) {
      const refund = await world.refund(refundId);
      return completeRefundFromWebhook(
        db,
        {
          eventId: options.eventId ?? world.nextEventId(),
          stripeRefundId: refund.stripeRefundId ?? `re_${refundId}`,
          paymentIntentId: world.paymentIntentId,
          amountPence: options.amountPence ?? refund.amountPence,
          status,
          shopRefundId: refundId,
          source: "refund.updated",
        },
        "off",
      );
    }

    /** A refund made in the Stripe dashboard: no row of ours, so the webhook creates one. */
    async function dashboardRefund(
      world: RefundWorld,
      amountPence: number,
      status: "succeeded" | "pending" = "succeeded",
    ) {
      const stripeRefundId = `re_dash_${world.nextEventId()}`;
      await completeRefundFromWebhook(
        db,
        {
          eventId: world.nextEventId(),
          stripeRefundId,
          paymentIntentId: world.paymentIntentId,
          amountPence,
          status,
          source: "refund.created",
        },
        "off",
      );
      const [row] = await db
        .select()
        .from(shopRefund)
        .where(eq(shopRefund.stripeRefundId, stripeRefundId));
      return requireDefined(row, "dashboard refund").id;
    }

    /** What finance's review will write: the split in force, confirmed. Used to stage a reviewed row. */
    async function markReviewed(
      world: RefundWorld,
      refundId: string,
      split: { artist: number; delivery: number; goodwill: number },
    ) {
      await db
        .update(shopPayoutRefundAdjustment)
        .set({
          status: "reviewed",
          artistPence: split.artist,
          deliveryPence: split.delivery,
          goodwillPence: split.goodwill,
          reviewedBySubjectId: "finance-1",
          reviewedAt: new Date(),
        })
        .where(eq(shopPayoutRefundAdjustment.refundId, refundId));
      await recomputePayoutRefunded(db, world.payoutId);
    }

    const must = async (world: RefundWorld, refundId: string) =>
      requireDefined(await world.adjustmentFor(refundId), "adjustment");

    const split = (row: {
      artistPence: number | null;
      deliveryPence: number | null;
      goodwillPence: number | null;
    }) => [row.artistPence, row.deliveryPence, row.goodwillPence];
    const defaults = (row: {
      defaultArtistPence: number | null;
      defaultDeliveryPence: number | null;
      defaultGoodwillPence: number | null;
    }) => [row.defaultArtistPence, row.defaultDeliveryPence, row.defaultGoodwillPence];

    describe("each row of the lifecycle", () => {
      it("a refund request creates an adjustment waiting for the refund, with the default split, and holds the payout", async () => {
        const world = await createRefundWorld(db, "life-request");
        const refundId = await request(world, { amountPence: 3_000 });

        const row = await world.adjustmentFor(refundId);
        expect(row).toMatchObject({ status: "waiting_for_refund", sharePence: 3_000, version: 1 });
        expect(defaults(requireDefined(row, "adjustment"))).toEqual([3_000, 0, 0]);
        expect(split(requireDefined(row, "adjustment"))).toEqual([null, null, null]);
        expect(await world.heldForRefund()).toBe(true);
        // The old single-value block is no longer written, so it cannot overwrite another hold.
        expect(await world.payout()).toMatchObject({
          blockedReason: null,
          status: "due",
          refundedPence: 0,
        });
      });

      it("Stripe reporting the refund succeeded moves it to review, and the payout stays held and unchanged", async () => {
        const world = await createRefundWorld(db, "life-succeeded");
        const refundId = await request(world, { amountPence: 3_000 });
        expect(await stripe(world, refundId, "succeeded")).toBe("processed");

        expect((await world.adjustmentFor(refundId))?.status).toBe("to_review");
        expect(await world.heldForRefund()).toBe(true);
        expect(await world.payout()).toMatchObject({
          status: "due",
          blockedReason: null,
          refundedPence: 0,
          netPence: ITEM_PENCE,
        });
      });

      it("a refund recorded as refunded outside LAX moves it to review", async () => {
        const world = await createRefundWorld(db, "life-outside");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "failed");
        expect((await world.adjustmentFor(refundId))?.status).toBe("refund_failed");

        await createMarkRefundSettledOutsideHandler({ uow: uow() })({
          refundId,
          reason: "Refunded by bank transfer",
          externalReference: "BT-1",
          actorSubjectId: ACTOR,
          idempotencyKey: `outside-${world.nextEventId()}`,
        });

        expect((await world.adjustmentFor(refundId))?.status).toBe("to_review");
        expect(await world.heldForRefund()).toBe(true);
      });

      it("Stripe reporting the refund failed keeps the hold as a failed refund", async () => {
        const world = await createRefundWorld(db, "life-failed");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "failed");

        expect((await world.adjustmentFor(refundId))?.status).toBe("refund_failed");
        expect(await world.heldForRefund()).toBe(true);
      });

      it("retrying a failed refund puts the adjustment back to waiting for the refund", async () => {
        const world = await createRefundWorld(db, "life-retry");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "failed");
        const gateway: PaymentRefundGateway = {
          submitRefund: async () => ({ ok: false, retryable: false, message: "unused" }),
          retrieveRefund: async () => ({ ok: true, state: "failed" }),
        };

        await createRetryRefundHandler({ uow: uow(), gateway })({
          refundId,
          actorSubjectId: ACTOR,
          idempotencyKey: `retry-${world.nextEventId()}`,
        });

        await markSent(refundId);
        const row = await world.adjustmentFor(refundId);
        expect(row?.status).toBe("waiting_for_refund");
        expect(row?.version).toBe(3);
        expect(await world.heldForRefund()).toBe(true);
      });

      it("Stripe cancelling the refund voids the adjustment and releases the hold", async () => {
        const world = await createRefundWorld(db, "life-cancelled");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "cancelled");

        expect((await world.adjustmentFor(refundId))?.status).toBe("void");
        expect(await world.heldForRefund()).toBe(false);
      });

      it("a second refund on the same item while the first is in review has its own row, and both hold", async () => {
        const world = await createRefundWorld(db, "life-two");
        const first = await request(world, { amountPence: 3_000 });
        await stripe(world, first, "succeeded");
        const second = await request(world, { amountPence: 2_000 });

        const rows = await world.adjustments();
        expect(rows.map((row) => [row.refundId, row.status, row.sharePence])).toEqual([
          [first, "to_review", 3_000],
          [second, "waiting_for_refund", 2_000],
        ]);
        expect(await world.heldForRefund()).toBe(true);
      });

      it("a refund the buyer's bank sent back, before review, stays in review, reopened, with nothing off the artist", async () => {
        const world = await createRefundWorld(db, "life-reversed-before");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "succeeded");
        await stripe(world, refundId, "failed");

        const row = await world.adjustmentFor(refundId);
        expect(row).toMatchObject({ status: "to_review", reopenedReason: "refund_reversed" });
        expect(defaults(requireDefined(row, "adjustment"))).toEqual([0, 0, 3_000]);
        expect(await world.heldForRefund()).toBe(true);
      });

      it("a refund reversed after review reopens it and takes it back off refunded and net", async () => {
        const world = await createRefundWorld(db, "life-reversed-after");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "succeeded");
        await markReviewed(world, refundId, { artist: 3_000, delivery: 0, goodwill: 0 });
        expect(await world.payout()).toMatchObject({ refundedPence: 3_000, netPence: 5_000 });
        expect(await world.heldForRefund()).toBe(false);

        await stripe(world, refundId, "failed");

        const row = await world.adjustmentFor(refundId);
        expect(row).toMatchObject({
          status: "to_review",
          reopenedReason: "refund_reversed",
          reviewedBySubjectId: null,
          reviewedAt: null,
        });
        expect(split(requireDefined(row, "adjustment"))).toEqual([null, null, null]);
        expect(await world.payout()).toMatchObject({ refundedPence: 0, netPence: ITEM_PENCE });
        expect(await world.heldForRefund()).toBe(true);
      });

      it("a refund reversed after the payout was paid reopens the review but changes nothing that was paid", async () => {
        const world = await createRefundWorld(db, "life-reversed-paid", { payoutStatus: "paid" });
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "succeeded");
        await stripe(world, refundId, "failed");

        expect((await world.adjustmentFor(refundId))?.reopenedReason).toBe("refund_reversed");
        expect(await world.payout()).toMatchObject({ status: "paid" });
      });

      it("a payout already paid is only marked as owed back for an artist part above £25.00", async () => {
        const small = await createRefundWorld(db, "life-paid-small", { payoutStatus: "paid" });
        const smallRefund = await request(small, { amountPence: 2_500 });
        await stripe(small, smallRefund, "succeeded");
        expect((await small.adjustmentFor(smallRefund))?.status).toBe("to_review");
        expect((await small.payout()).blockedReason).toBeNull();

        const large = await createRefundWorld(db, "life-paid-large", { payoutStatus: "paid" });
        const largeRefund = await request(large, { amountPence: 2_501 });
        await stripe(large, largeRefund, "succeeded");
        expect((await large.adjustmentFor(largeRefund))?.status).toBe("to_review");
        expect((await large.payout()).blockedReason).toBe("clawback");
      });

      it("a refund reversed after review and after the payout was paid leaves refunded and net as they were paid", async () => {
        const world = await createRefundWorld(db, "life-reversed-reviewed-paid");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "succeeded");
        await markReviewed(world, refundId, { artist: 3_000, delivery: 0, goodwill: 0 });
        await db
          .update(shopPayoutLedger)
          .set({
            status: "paid",
            paidAt: new Date(),
            paidReference: "ref",
            paidBySubjectId: "staff",
          })
          .where(eq(shopPayoutLedger.id, world.payoutId));

        await stripe(world, refundId, "failed");

        expect(await world.adjustmentFor(refundId)).toMatchObject({
          status: "to_review",
          reopenedReason: "refund_reversed",
        });
        expect(await world.payout()).toMatchObject({
          status: "paid",
          refundedPence: 3_000,
          netPence: 5_000,
        });
      });

      it("a later refund with nothing off the artist does not make a paid payout owe back what was already taken off before payment", async () => {
        const world = await createRefundWorld(db, "life-paid-after-review");
        const itemRefund = await request(world, { amountPence: 6_000 });
        await stripe(world, itemRefund, "succeeded");
        await markReviewed(world, itemRefund, { artist: 6_000, delivery: 0, goodwill: 0 });
        await db
          .update(shopPayoutLedger)
          .set({
            status: "paid",
            paidAt: new Date(),
            paidReference: "ref",
            paidBySubjectId: "staff",
          })
          .where(eq(shopPayoutLedger.id, world.payoutId));
        expect(await world.payout()).toMatchObject({ netPence: 2_000, refundedPence: 6_000 });

        const deliveryRefund = await request(world, {
          amountPence: 1_200,
          purpose: "delivery",
          onLine: false,
        });
        await stripe(world, deliveryRefund, "succeeded");

        expect((await world.adjustmentFor(deliveryRefund))?.status).toBe("to_review");
        expect((await world.payout()).blockedReason).toBeNull();
      });

      it("an item refunded in full and then sent back by the bank returns the payout to the refund period, held for review", async () => {
        const world = await createRefundWorld(db, "life-full-reversed");
        await world.recordPossession();
        const refundId = await request(world, { amountPence: ITEM_PENCE });
        await stripe(world, refundId, "succeeded");
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "refund",
        });

        await stripe(world, refundId, "failed");

        expect(await world.payout()).toMatchObject({
          status: "pending_refund_period",
          blockedReason: null,
          refundedPence: 0,
          netPence: ITEM_PENCE,
        });
        expect(await world.adjustmentFor(refundId)).toMatchObject({
          status: "to_review",
          reopenedReason: "refund_reversed",
        });
        expect(await world.heldForRefund()).toBe(true);
      });

      it("a payout cancelled for another reason stays cancelled, untouched, when a refund on it is sent back", async () => {
        const world = await createRefundWorld(db, "life-full-reversed-other");
        const refundId = await request(world, { amountPence: ITEM_PENCE });
        await stripe(world, refundId, "succeeded");
        await db
          .update(shopPayoutLedger)
          .set({ blockedReason: "dispute_lost" })
          .where(eq(shopPayoutLedger.id, world.payoutId));

        await stripe(world, refundId, "failed");

        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "dispute_lost",
          refundedPence: ITEM_PENCE,
          netPence: 0,
        });
      });

      it("a payout cancelled by a refund stays cancelled when another refund is sent back and the item is still refunded in full", async () => {
        const world = await createRefundWorld(db, "life-full-reversed-still-full");
        await world.recordPossession();
        const first = await request(world, { amountPence: 5_000 });
        const second = await request(world, { amountPence: 3_000 });
        // The first refund's proposal takes the whole of the artist's share, so the full-refund
        // loop caps the second's artist part to nothing.
        await db
          .update(shopPayoutRefundAdjustment)
          .set({
            sharePence: ITEM_PENCE,
            defaultArtistPence: ITEM_PENCE,
            defaultDeliveryPence: 0,
            defaultGoodwillPence: 0,
          })
          .where(eq(shopPayoutRefundAdjustment.refundId, first));
        await stripe(world, second, "succeeded");
        await stripe(world, first, "succeeded");
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "refund",
        });
        expect(split(await must(world, second))).toEqual([0, 0, 3_000]);

        await stripe(world, second, "failed");

        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          refundedPence: ITEM_PENCE,
          netPence: 0,
        });
        expect((await world.adjustmentFor(second))?.reopenedReason).toBe("refund_reversed");
      });

      it("a full refund sent back keeps the delivery hold on an item that has not been handed over", async () => {
        const world = await createRefundWorld(db, "life-reversed-pending-possession", {
          payoutStatus: "pending_refund_period",
          blockedReason: "pending_possession",
        });
        const fulfilmentId = await world.fulfilmentId();
        const refundId = await request(world, { amountPence: ITEM_PENCE });
        await stripe(world, refundId, "succeeded");
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "refund",
        });

        await stripe(world, refundId, "failed");

        expect(await world.payout()).toMatchObject({
          status: "pending_refund_period",
          blockedReason: "pending_possession",
          refundedPence: 0,
          netPence: ITEM_PENCE,
        });

        // Handing the item over releases it the way it releases any payout.
        await db
          .update(shopFulfilment)
          .set({ status: "ready_for_collection" })
          .where(eq(shopFulfilment.id, fulfilmentId));
        await createDrizzleFulfilmentWriter(db, {
          daysAfterPossession: 14,
          personalisedGoodsExempt: false,
        }).updateStatus({
          fulfilmentId,
          status: "collected",
          possessionAt: new Date().toISOString(),
          actorSubjectId: ACTOR,
        });
        expect(await world.payout()).toMatchObject({ blockedReason: null });
        expect(await world.heldForRefund()).toBe(true);
      });

      it("a sale cancelled after possession stays cancelled when its refund is sent back", async () => {
        const world = await createRefundWorld(db, "life-reversed-cancellation", {
          payoutStatus: "pending_refund_period",
          blockedReason: "cancellation",
        });
        await world.recordPossession();
        const refundId = await world.recordCancellation();
        await reconcileRefundAdjustments(db, refundId);
        await stripe(world, refundId, "succeeded");
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "refund",
        });

        await stripe(world, refundId, "failed");

        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          refundedPence: ITEM_PENCE,
          netPence: 0,
        });
      });

      it("a payout cancelled by a refund stays cancelled when the order's dispute was lost", async () => {
        const world = await createRefundWorld(db, "life-reversed-dispute-lost");
        await world.recordPossession();
        const refundId = await request(world, { amountPence: ITEM_PENCE });
        await stripe(world, refundId, "succeeded");
        await handleStripeDisputeWebhook(
          db,
          {
            eventId: world.nextEventId(),
            stripeDisputeId: `dp_${world.suffix}`,
            paymentIntentId: world.paymentIntentId,
            amountPence: 100,
            status: "opened",
          },
          { domainEventMode: "off" },
        );
        await handleStripeDisputeWebhook(
          db,
          {
            eventId: world.nextEventId(),
            stripeDisputeId: `dp_${world.suffix}`,
            paymentIntentId: world.paymentIntentId,
            amountPence: 100,
            status: "closed",
            outcome: "lost",
          },
          { domainEventMode: "off" },
        );
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "refund",
        });

        await stripe(world, refundId, "failed");

        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "refund",
        });
      });

      it("a payout that comes back takes its other refunds back: closed rows reopen and refunds raised while it was cancelled get theirs", async () => {
        const world = await createRefundWorld(db, "life-reopen-restores");
        await world.recordPossession();
        const waiting = await request(world, {
          amountPence: 200,
          purpose: "delivery",
          onLine: false,
        });
        // A refund made in the Stripe dashboard that has succeeded and waits for review.
        const settled = await dashboardRefund(world, 800);
        expect((await world.adjustmentFor(settled))?.status).toBe("to_review");
        const full = await request(world, { amountPence: ITEM_PENCE });
        await stripe(world, full, "succeeded");
        expect((await world.adjustmentFor(waiting))?.status).toBe("void");
        expect((await world.adjustmentFor(settled))?.status).toBe("void");
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          refundedPence: ITEM_PENCE,
          netPence: 0,
        });
        const whileCancelled = await request(world, {
          amountPence: 100,
          purpose: "goodwill",
          onLine: false,
        });
        expect(await world.adjustmentFor(whileCancelled)).toBeUndefined();

        await stripe(world, full, "failed");

        expect(await world.payout()).toMatchObject({
          status: "pending_refund_period",
          refundedPence: 0,
          netPence: ITEM_PENCE,
        });
        expect((await world.adjustmentFor(waiting))?.status).toBe("waiting_for_refund");
        expect((await world.adjustmentFor(settled))?.status).toBe("to_review");
        expect((await world.adjustmentFor(whileCancelled))?.status).toBe("waiting_for_refund");
        expect((await world.adjustmentFor(full))?.status).toBe("to_review");
        const restored = requireDefined(await world.adjustmentFor(waiting), "restored row");
        const [audit] = await db
          .select({ afterJson: shopAdminAudit.afterJson })
          .from(shopAdminAudit)
          .where(
            and(
              eq(shopAdminAudit.targetId, restored.id),
              eq(shopAdminAudit.action, "refund_adjustment.status_changed"),
              eq(shopAdminAudit.actorSubjectId, "system:refund-settlement"),
            ),
          )
          .orderBy(desc(shopAdminAudit.createdAt))
          .limit(1);
        expect(JSON.parse(String(audit?.afterJson))).toMatchObject({ reason: "payout_reopened" });
      });

      it("a payout cancelled by a full refund before delivery gets its cancellation period when it comes back after delivery", async () => {
        const dueAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
        const world = await createRefundWorld(db, "life-reopen-period", {
          payoutStatus: "pending_refund_period",
          blockedReason: "pending_possession",
          payoutDueAt: dueAt,
        });
        await db
          .insert(shopPayeeCompliance)
          .values({ partyId: world.ownerPartyId, status: "not_required" });
        // A second line on the order, whose payout the possession writer does stamp.
        const [first] = await db
          .select({ artworkId: shopOrderLine.artworkId })
          .from(shopOrderLine)
          .where(eq(shopOrderLine.id, world.lineId));
        const artworkId = requireDefined(first?.artworkId, "artwork");
        const otherEdition = await db
          .select()
          .from(shopEdition)
          .where(and(eq(shopEdition.artworkId, artworkId), isNull(shopEdition.reservedByOrderId)))
          .orderBy(shopEdition.editionNumber)
          .limit(1);
        const edition = requireDefined(otherEdition[0], "second print");
        const [lineB] = await db
          .insert(shopOrderLine)
          .values({
            orderId: world.orderId,
            editionId: edition.id,
            artworkId,
            sellerPartyId: world.ownerPartyId,
            editionNumber: edition.editionNumber,
            unitPricePence: ITEM_PENCE,
          })
          .returning({ id: shopOrderLine.id });
        const [payoutB] = await db
          .insert(shopPayoutLedger)
          .values({
            orderLineId: requireDefined(lineB?.id, "second line"),
            ownerPartyId: world.ownerPartyId,
            grossPence: ITEM_PENCE,
            deductionsPence: 0,
            netPence: ITEM_PENCE,
            payoutDueAt: dueAt,
            status: "pending_refund_period",
            source: "order_line",
            blockedReason: "pending_possession",
          })
          .returning({ id: shopPayoutLedger.id });

        const refundId = await request(world, { amountPence: ITEM_PENCE });
        await stripe(world, refundId, "succeeded");
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "refund",
          cancellationPeriodEndsAt: null,
        });

        // Delivery is recorded through the real writer: it only stamps payouts still held for it.
        const fulfilmentId = await world.fulfilmentId();
        await db
          .update(shopFulfilment)
          .set({ status: "ready_for_collection" })
          .where(eq(shopFulfilment.id, fulfilmentId));
        await createDrizzleFulfilmentWriter(db, {
          daysAfterPossession: 14,
          personalisedGoodsExempt: false,
        }).updateStatus({
          fulfilmentId,
          status: "collected",
          possessionAt: new Date().toISOString(),
          actorSubjectId: ACTOR,
        });
        const [order] = await db
          .select({ endsAt: shopOrder.refundPeriodEndsAt })
          .from(shopOrder)
          .where(eq(shopOrder.id, world.orderId));
        const periodEnd = requireDefined(order?.endsAt, "refund period end");
        const [stamped] = await db
          .select({ endsAt: shopPayoutLedger.cancellationPeriodEndsAt })
          .from(shopPayoutLedger)
          .where(eq(shopPayoutLedger.id, requireDefined(payoutB?.id, "second payout")));
        expect(stamped?.endsAt).toEqual(periodEnd);
        expect(await world.payout()).toMatchObject({ cancellationPeriodEndsAt: null });

        await stripe(world, refundId, "failed");

        const reopened = await world.payout();
        expect(reopened).toMatchObject({ status: "pending_refund_period", blockedReason: null });
        expect(reopened.cancellationPeriodEndsAt).toEqual(periodEnd);
        expect(reopened.payoutDueAt).toEqual(periodEnd);
        // Review holds the payout until staff decide, so release it to see the period alone.
        await db
          .update(shopPayoutRefundAdjustment)
          .set({
            status: "reviewed",
            artistPence: 0,
            deliveryPence: 0,
            goodwillPence: 8_000,
            reviewedBySubjectId: ACTOR,
            reviewedAt: new Date(),
            reviewNote: "LAX bears it",
          })
          .where(eq(shopPayoutRefundAdjustment.payoutId, world.payoutId));
        await createRunPayoutEligibilityHandler(db)(new Date(periodEnd.getTime() - 60_000));
        expect((await world.payout()).status).toBe("pending_refund_period");
        await createRunPayoutEligibilityHandler(db)(new Date(periodEnd.getTime() + 60_000));
        expect((await world.payout()).status).toBe("due");
      });

      it("a payout cancelled by a full refund and then by a print swap to LAX stays cancelled when the refund is sent back", async () => {
        const world = await createRefundWorld(db, "life-swap-after-refund");
        await world.recordPossession();
        const waiting = await request(world, {
          amountPence: 500,
          purpose: "delivery",
          onLine: false,
        });
        const full = await request(world, { amountPence: ITEM_PENCE });
        await stripe(world, full, "succeeded");
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "refund",
        });
        expect((await world.adjustmentFor(waiting))?.status).toBe("void");

        const [line] = await db
          .select({ artworkId: shopOrderLine.artworkId })
          .from(shopOrderLine)
          .where(eq(shopOrderLine.id, world.lineId));
        const artworkId = requireDefined(line?.artworkId, "artwork");
        // The artist sold this print; LAX holds the one that is sent instead.
        await db
          .update(shopOrderLine)
          .set({ sellerPartyId: world.ownerPartyId })
          .where(eq(shopOrderLine.id, world.lineId));
        const [laxParty] = await db
          .select({ id: shopParty.id })
          .from(shopParty)
          .where(eq(shopParty.kind, "lax"))
          .limit(1);
        const laxPartyId = requireDefined(laxParty?.id, "lax party");
        const [target] = await db
          .select()
          .from(shopEdition)
          .where(and(eq(shopEdition.artworkId, artworkId), isNull(shopEdition.reservedByOrderId)))
          .orderBy(shopEdition.editionNumber)
          .limit(1);
        const to = requireDefined(target, "print to send");
        await db
          .update(shopEdition)
          .set({ listingStatus: "authorised", ownerPartyId: laxPartyId })
          .where(eq(shopEdition.id, to.id));
        const packLine = requireDefined(
          await createDrizzlePackLineStore(db).lock(world.lineId),
          "pack line",
        );
        await db.transaction((tx) =>
          createDrizzlePrintSwapStore(tx as unknown as Database).move({
            line: packLine,
            to: {
              editionId: to.id,
              stockRef: to.stockRef,
              editionNumber: to.editionNumber,
              proofNumber: to.proofNumber,
              labelCode: to.labelCode,
              ownerPartyId: laxPartyId,
              saleAuthorisedAt: to.saleAuthorisedAt,
              freeToSell: true,
            },
            fromLabel: "sold",
            toLabel: "sent",
            reason: "Creased in the drawer",
            actorSubjectId: ACTOR,
          }),
        );
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "print_swapped",
        });

        await stripe(world, full, "failed");

        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "print_swapped",
        });
        expect((await world.adjustmentFor(waiting))?.status).toBe("void");
        const open = (await world.adjustments()).filter((row) => row.status !== "void");
        expect(open.map((row) => row.refundId)).not.toContain(waiting);
      });

      it("an item refunded in full voids the refunds still waiting or failed on that payout", async () => {
        const world = await createRefundWorld(db, "life-full-voids-open");
        const waiting = await request(world, {
          amountPence: 500,
          purpose: "delivery",
          onLine: false,
        });
        const failed = await request(world, {
          amountPence: 400,
          purpose: "delivery",
          onLine: false,
        });
        await stripe(world, failed, "failed");
        const full = await request(world, { amountPence: ITEM_PENCE });

        await stripe(world, full, "succeeded");

        expect((await world.adjustmentFor(full))?.status).toBe("applied");
        expect((await world.adjustmentFor(waiting))?.status).toBe("void");
        expect((await world.adjustmentFor(failed))?.status).toBe("void");
        expect(await world.payout()).toMatchObject({ status: "cancelled" });
        expect(await world.heldForRefund()).toBe(false);
      });

      it("an item refunded in full also closes a review that has no split proposed", async () => {
        const world = await createRefundWorld(db, "life-full-voids-no-split", {
          deductionsPence: 1_000,
        });
        const dashboard = await dashboardRefund(world, 1_000);
        expect(defaults(await must(world, dashboard))).toEqual([null, null, null]);
        const full = await request(world, { amountPence: ITEM_PENCE - 1_000 });

        await stripe(world, full, "succeeded");

        expect(await world.payout()).toMatchObject({ status: "cancelled" });
        expect((await world.adjustmentFor(dashboard))?.status).toBe("void");
        expect(await world.heldForRefund()).toBe(false);
      });

      it("an item refunded in full applies the adjustment and cancels the payout, with nothing to review", async () => {
        const world = await createRefundWorld(db, "life-full");
        const refundId = await request(world, { amountPence: ITEM_PENCE });
        expect((await world.payout()).status).toBe("due");
        await stripe(world, refundId, "succeeded");

        const row = await world.adjustmentFor(refundId);
        expect(row).toMatchObject({ status: "applied", reviewedBySubjectId: null });
        expect(split(requireDefined(row, "adjustment"))).toEqual([ITEM_PENCE, 0, 0]);
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "refund",
          refundedPence: ITEM_PENCE,
          netPence: 0,
        });
        expect(await world.heldForRefund()).toBe(false);
      });

      it("an item refunded in full emails the seller once that no payout will be made", async () => {
        const world = await createRefundWorld(db, "life-full-email");
        const [seller] = await db
          .select({ subject: shopParty.identitySubjectId })
          .from(shopParty)
          .where(eq(shopParty.id, world.ownerPartyId));
        await db.insert(shopUserProfile).values({
          identitySubjectId: requireDefined(seller?.subject, "seller subject"),
          email: "artist@example.test",
          name: "Artist",
        });
        const refundId = await request(world, { amountPence: ITEM_PENCE });
        await stripe(world, refundId, "succeeded");
        expect((await world.payout()).status).toBe("cancelled");

        const adjustment = requireDefined(await world.adjustmentFor(refundId), "adjustment");
        const key = `payout-reduced-seller:${adjustment.id}`;
        const sent = () =>
          db
            .select({ template: emailOutbox.template, vars: emailOutbox.vars })
            .from(emailOutbox)
            .where(eq(emailOutbox.idempotencyKey, key));
        const [email, ...rest] = await sent();
        expect(rest).toEqual([]);
        expect(email).toMatchObject({
          template: "shop-payout-reduced-seller",
          vars: { refundedPence: ITEM_PENCE, payoutNowPence: 0, payableOn: null },
        });

        // The same refund settling again changes nothing and sends nothing more.
        await stripe(world, refundId, "succeeded");
        expect(await sent()).toHaveLength(1);
      });

      it("refunding the whole order applies each item's adjustment and cancels the payouts", async () => {
        const world = await createRefundWorld(db, "life-whole");
        const refundId = await request(world, {
          amountPence: ITEM_PENCE + DELIVERY_PENCE,
          onLine: false,
        });
        expect((await world.refund(refundId)).purpose).toBe("whole_order");
        const waiting = await world.adjustmentFor(refundId);
        expect(defaults(requireDefined(waiting, "adjustment"))).toEqual([
          ITEM_PENCE,
          DELIVERY_PENCE,
          0,
        ]);

        await stripe(world, refundId, "succeeded");

        expect(await world.adjustmentFor(refundId)).toMatchObject({ status: "applied" });
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          refundedPence: ITEM_PENCE,
          netPence: 0,
        });
      });

      it("a refund made in the Stripe dashboard, including one made by a dispute, goes to review with no default", async () => {
        const world = await createRefundWorld(db, "life-dashboard");
        const refundId = await dashboardRefund(world, 3_000);

        expect((await world.refund(refundId)).purpose).toBe("not_stated");
        const row = await world.adjustmentFor(refundId);
        expect(row).toMatchObject({ status: "to_review", sharePence: 3_000 });
        expect(defaults(requireDefined(row, "adjustment"))).toEqual([null, null, null]);
        expect(await world.heldForRefund()).toBe(true);
      });

      it("a refund with no stated purpose is not cancelled into a full refund, however much it is", async () => {
        const world = await createRefundWorld(db, "life-not-stated-full");
        const refundId = await dashboardRefund(world, ITEM_PENCE + DELIVERY_PENCE);

        expect((await world.adjustmentFor(refundId))?.status).toBe("to_review");
        expect(await world.payout()).toMatchObject({ status: "due", refundedPence: 0 });
        expect(await world.heldForRefund()).toBe(true);
      });

      it("a refund of a frame touches no payout", async () => {
        const world = await createRefundWorld(db, "life-frame");
        const refundId = await request(world, { amountPence: 1_000, purpose: "frame" });
        await stripe(world, refundId, "succeeded");

        expect(await world.adjustments()).toEqual([]);
        expect(await world.heldForRefund()).toBe(false);
      });

      it("writes an audit entry for every change", async () => {
        const world = await createRefundWorld(db, "life-audit");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "succeeded");
        const row = requireDefined(await world.adjustmentFor(refundId), "adjustment");

        const audit = await db
          .select({ action: shopAdminAudit.action })
          .from(shopAdminAudit)
          .where(eq(shopAdminAudit.targetId, row.id));
        expect(audit.map((entry) => entry.action).sort()).toEqual([
          "refund_adjustment.created",
          "refund_adjustment.status_changed",
        ]);
      });
    });

    describe("a payout that appears after a refund was requested", () => {
      it("takes on a refund still on its way, and not one that settled before it existed", async () => {
        const world = await createRefundWorld(db, "adopt", { withPayout: false });
        const settledBefore = await request(world, { amountPence: 1_000 });
        await stripe(world, settledBefore, "succeeded");
        const onItsWay = await request(world, { amountPence: 2_000 });
        expect(await db.select().from(shopPayoutRefundAdjustment)).not.toContainEqual(
          expect.objectContaining({ refundId: onItsWay }),
        );

        await world.addPayout();
        await db.transaction(async (tx) => adoptRefundsInProgress(tx as Database, world.orderId));

        expect((await world.adjustments()).map((row) => [row.refundId, row.status])).toEqual([
          [onItsWay, "waiting_for_refund"],
        ]);
        expect(await world.heldForRefund()).toBe(true);
      });
    });

    describe("a delivery or goodwill refund never touches the artist", () => {
      it("a delivery refund goes to review with nothing off the artist, and the payout stays whole", async () => {
        const world = await createRefundWorld(db, "split-delivery");
        const refundId = await request(world, {
          amountPence: DELIVERY_PENCE,
          onLine: false,
          purpose: "delivery",
        });
        expect(defaults(await must(world, refundId))).toEqual([0, DELIVERY_PENCE, 0]);
        await stripe(world, refundId, "succeeded");

        expect((await world.adjustmentFor(refundId))?.status).toBe("to_review");
        expect(await world.payout()).toMatchObject({
          status: "due",
          refundedPence: 0,
          netPence: ITEM_PENCE,
        });
      });

      it("a goodwill refund as large as the item neither cancels nor reduces the payout", async () => {
        const world = await createRefundWorld(db, "split-goodwill");
        const refundId = await request(world, {
          amountPence: ITEM_PENCE,
          onLine: false,
          reason: "goodwill",
        });
        expect((await world.refund(refundId)).purpose).toBe("goodwill");
        expect(defaults(await must(world, refundId))).toEqual([0, 0, ITEM_PENCE]);
        await stripe(world, refundId, "succeeded");

        expect((await world.adjustmentFor(refundId))?.status).toBe("to_review");
        expect(await world.payout()).toMatchObject({
          status: "due",
          blockedReason: null,
          refundedPence: 0,
          netPence: ITEM_PENCE,
        });
      });

      it("an item refund above what is left of the sale price puts the rest on LAX as goodwill", async () => {
        const world = await createRefundWorld(db, "split-item-excess", { deductionsPence: 1_000 });
        const refundId = await request(world, { amountPence: ITEM_PENCE });
        // The artist would be paid £70.00, so at most £70.00 can come off.
        expect(defaults(await must(world, refundId))).toEqual([7_000, 0, 1_000]);
        await stripe(world, refundId, "succeeded");
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          refundedPence: 7_000,
          netPence: 0,
        });
      });
    });

    describe("replays and events out of order", () => {
      it("the same event delivered twice changes nothing the second time", async () => {
        const world = await createRefundWorld(db, "replay-same");
        const refundId = await request(world, { amountPence: 3_000 });
        const eventId = world.nextEventId();
        expect(await stripe(world, refundId, "succeeded", { eventId })).toBe("processed");
        const before = await world.adjustmentFor(refundId);

        expect(await stripe(world, refundId, "succeeded", { eventId })).toBe("duplicate");
        expect(await world.adjustmentFor(refundId)).toEqual(before);
      });

      it("a second event for the same state, with a new id, changes nothing", async () => {
        const world = await createRefundWorld(db, "replay-new-id");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "succeeded");
        const before = await world.adjustmentFor(refundId);

        await stripe(world, refundId, "succeeded");

        expect(await world.adjustments()).toHaveLength(1);
        expect(await world.adjustmentFor(refundId)).toEqual(before);
      });

      it("reconciling again and again is a no-op", async () => {
        const world = await createRefundWorld(db, "replay-reconcile");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "succeeded");
        const before = await world.adjustmentFor(refundId);

        await db.transaction(async (tx) => {
          await reconcileRefundAdjustments(tx as Database, refundId);
          await reconcileRefundAdjustments(tx as Database, refundId);
        });

        expect(await world.adjustmentFor(refundId)).toEqual(before);
      });

      it("a late 'pending' event after the refund succeeded does not move the adjustment back", async () => {
        const world = await createRefundWorld(db, "ooo-pending-after");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "succeeded");
        await stripe(world, refundId, "pending");

        expect((await world.adjustmentFor(refundId))?.status).toBe("to_review");
      });

      it("a late 'cancelled' event after the refund succeeded does not void the adjustment", async () => {
        const world = await createRefundWorld(db, "ooo-succeeded-first");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "succeeded");
        await stripe(world, refundId, "cancelled");

        expect((await world.refund(refundId)).status).toBe("succeeded");
        expect((await world.adjustmentFor(refundId))?.status).toBe("to_review");
      });

      it("a dashboard refund first seen as pending is held, then reviewed once it succeeds", async () => {
        const world = await createRefundWorld(db, "ooo-dashboard-pending");
        const refundId = await dashboardRefund(world, 3_000, "pending");
        expect((await world.adjustmentFor(refundId))?.status).toBe("waiting_for_refund");
        expect(await world.heldForRefund()).toBe(true);

        const refund = await world.refund(refundId);
        await completeRefundFromWebhook(
          db,
          {
            eventId: world.nextEventId(),
            stripeRefundId: requireDefined(refund.stripeRefundId, "stripe id"),
            paymentIntentId: world.paymentIntentId,
            amountPence: 3_000,
            status: "succeeded",
            source: "refund.updated",
          },
          "off",
        );
        expect((await world.adjustmentFor(refundId))?.status).toBe("to_review");
      });

      it("a void adjustment is never brought back by a later event", async () => {
        const world = await createRefundWorld(db, "ooo-void-stays");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "cancelled");
        await db.transaction(async (tx) => reconcileRefundAdjustments(tx as Database, refundId));

        expect((await world.adjustmentFor(refundId))?.status).toBe("void");
        expect(await world.adjustments()).toHaveLength(1);
      });

      it("two refunds on one payout settling at the same time both get their adjustment, with no deadlock", async () => {
        const world = await createRefundWorld(db, "ooo-concurrent");
        const first = await request(world, { amountPence: 2_000 });
        const second = await request(world, { amountPence: 1_000 });

        await Promise.all([stripe(world, first, "succeeded"), stripe(world, second, "succeeded")]);

        const rows = await world.adjustments();
        expect(rows.map((row) => row.status)).toEqual(["to_review", "to_review"]);
        expect(await world.payout()).toMatchObject({ status: "due", refundedPence: 0 });
      });

      it("two refunds that together cover the item apply together, and the artist never loses more than the item", async () => {
        const world = await createRefundWorld(db, "ooo-two-full");
        const first = await request(world, { amountPence: 5_000 });
        const second = await request(world, { amountPence: 3_000 });
        expect(defaults(await must(world, second))).toEqual([3_000, 0, 0]);

        await stripe(world, first, "succeeded");
        expect((await world.payout()).status).toBe("due");
        await stripe(world, second, "succeeded");

        expect((await world.adjustments()).map((row) => row.status)).toEqual([
          "applied",
          "applied",
        ]);
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          refundedPence: ITEM_PENCE,
          netPence: 0,
        });
      });
    });

    describe("a dispute and a refund on the same order", () => {
      const dispute = (
        world: RefundWorld,
        status: "opened" | "closed",
        outcome?: "won" | "lost" | "withdrawn",
      ) =>
        handleStripeDisputeWebhook(
          db,
          {
            eventId: world.nextEventId(),
            stripeDisputeId: `dp_${world.suffix}`,
            paymentIntentId: world.paymentIntentId,
            amountPence: 100,
            status,
            ...(outcome ? { outcome } : {}),
          },
          { domainEventMode: "off" },
        );

      it("a dispute opened while a refund is open leaves the refund hold in place, and winning the dispute does not clear it", async () => {
        const world = await createRefundWorld(db, "dispute-both");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "succeeded");
        await dispute(world, "opened");
        expect((await world.payout()).blockedReason).toBe("dispute");
        expect((await world.adjustmentFor(refundId))?.status).toBe("to_review");

        await dispute(world, "closed", "won");

        expect((await world.payout()).blockedReason).toBeNull();
        expect(await world.heldForRefund()).toBe(true);
      });

      it("a lost dispute voids every open adjustment and cancels the payout", async () => {
        const world = await createRefundWorld(db, "dispute-lost");
        const waiting = await request(world, { amountPence: 1_000 });
        const inReview = await request(world, { amountPence: 2_000 });
        await stripe(world, inReview, "succeeded");
        const failed = await request(world, { amountPence: 500 });
        await stripe(world, failed, "failed");
        await dispute(world, "opened");

        await dispute(world, "closed", "lost");

        const rows = await world.adjustments();
        expect(rows.map((row) => row.status)).toEqual(["void", "void", "void"]);
        expect(rows.map((row) => row.refundId).sort()).toEqual([waiting, inReview, failed].sort());
        expect(await world.payout()).toMatchObject({
          status: "cancelled",
          blockedReason: "dispute_lost",
        });
        expect(await world.heldForRefund()).toBe(false);
      });

      it("a lost dispute leaves the review of a payout that was already paid open", async () => {
        const world = await createRefundWorld(db, "dispute-lost-paid", { payoutStatus: "paid" });
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "succeeded");
        await dispute(world, "opened");

        await dispute(world, "closed", "lost");

        expect((await world.adjustmentFor(refundId))?.status).toBe("to_review");
        expect(await world.payout()).toMatchObject({ status: "paid", blockedReason: "clawback" });
      });

      it("a lost dispute leaves an adjustment that is already reviewed or applied as it was", async () => {
        const world = await createRefundWorld(db, "dispute-lost-reviewed");
        const refundId = await request(world, { amountPence: 3_000 });
        await stripe(world, refundId, "succeeded");
        await markReviewed(world, refundId, { artist: 3_000, delivery: 0, goodwill: 0 });
        await dispute(world, "opened");

        await dispute(world, "closed", "lost");

        expect((await world.adjustmentFor(refundId))?.status).toBe("reviewed");
      });

      it("a closed dispute that is not lost releases nothing that a refund still holds", async () => {
        const world = await createRefundWorld(db, "dispute-withdrawn");
        const refundId = await request(world, { amountPence: 3_000 });
        await dispute(world, "opened");
        await dispute(world, "closed", "withdrawn");

        expect((await world.adjustmentFor(refundId))?.status).toBe("waiting_for_refund");
        expect(await world.heldForRefund()).toBe(true);
      });
    });

    it("never lets the payout's net disagree with what was refunded", async () => {
      const world = await createRefundWorld(db, "net-check");
      const refundId = await request(world, { amountPence: 3_000 });
      await stripe(world, refundId, "succeeded");
      await markReviewed(world, refundId, { artist: 3_000, delivery: 0, goodwill: 0 });

      // The database refuses a refunded figure the net does not match.
      await expect(
        db
          .update(shopPayoutLedger)
          .set({ refundedPence: 1 })
          .where(eq(shopPayoutLedger.id, world.payoutId)),
      ).rejects.toThrow();
      const [row] = await db
        .select()
        .from(shopPayoutLedger)
        .where(and(eq(shopPayoutLedger.id, world.payoutId)));
      expect(row).toMatchObject({ refundedPence: 3_000, netPence: 5_000 });
    });
  },
);
