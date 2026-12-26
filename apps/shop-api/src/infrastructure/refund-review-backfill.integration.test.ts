import type { Database } from "@auction/db";
import {
  shopAdminAudit,
  shopOrder,
  shopPayoutLedger,
  shopPayoutRefundAdjustment,
  shopRefund,
} from "@auction/db/schema";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type RefundWorld, createRefundWorld } from "../test-support/refund-world.js";
import { requireDefined } from "../test-support/shop-fixtures.js";
import {
  createShopDb,
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../test-support/shop-integration-setup.js";
import { runRefundReviewBackfill } from "./refund-review-backfill.js";

const OPERATOR = "ops:backfill-test@example.com";
const PERIOD_ENDS_AT = new Date("2026-12-01T00:00:00Z");

describe.skipIf(!hasShopIntegrationDb)(
  "backfill of payouts held by the old refund review flag (integration)",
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

    let refundCounter = 0;
    async function addRefund(
      world: RefundWorld,
      input: { status: "pending" | "succeeded" | "failed"; amountPence: number; onLine: boolean },
    ) {
      refundCounter += 1;
      const [refund] = await db
        .insert(shopRefund)
        .values({
          orderId: world.orderId,
          ...(input.onLine ? { orderLineId: world.lineId } : {}),
          amountPence: input.amountPence,
          status: input.status,
          purpose: "not_stated",
          source: "admin",
          stripeRefundId: `re_${world.suffix}_${refundCounter}`,
          idempotencyKey: `backfill-${world.suffix}-${refundCounter}`,
          requestedBySubjectId: "staff-1",
        })
        .returning({ id: shopRefund.id });
      return requireDefined(refund?.id, "refund");
    }

    /** A payout the old flow left held: refund_review on it, and no adjustments. */
    const holdWithOldFlag = (world: RefundWorld) =>
      db
        .update(shopPayoutLedger)
        .set({ blockedReason: "refund_review", cancellationPeriodEndsAt: null })
        .where(eq(shopPayoutLedger.id, world.payoutId));

    const auditCount = async (payoutId: string) =>
      (
        await db
          .select({ id: shopAdminAudit.id })
          .from(shopAdminAudit)
          .where(
            and(
              eq(shopAdminAudit.action, "payout.refund_review_backfilled"),
              eq(shopAdminAudit.targetId, payoutId),
            ),
          )
      ).length;

    it("dry run changes nothing, a run creates the adjustments, and a re-run does nothing", async () => {
      // A payout still waiting for delivery, with a refund that went through and one that failed.
      const waiting = await createRefundWorld(db, "backfill-waiting", {
        payoutStatus: "pending_refund_period",
      });
      const succeeded = await addRefund(waiting, {
        status: "succeeded",
        amountPence: 1_000,
        onLine: true,
      });
      const failed = await addRefund(waiting, {
        status: "failed",
        amountPence: 500,
        onLine: true,
      });
      await holdWithOldFlag(waiting);

      // A payout whose item was handed over, with a goodwill gesture made to the order.
      const handedOver = await createRefundWorld(db, "backfill-handed-over", {
        payoutStatus: "due",
      });
      await handedOver.recordPossession();
      await db
        .update(shopOrder)
        .set({ refundPeriodEndsAt: PERIOD_ENDS_AT })
        .where(eq(shopOrder.id, handedOver.orderId));
      const gesture = await addRefund(handedOver, {
        status: "succeeded",
        amountPence: 700,
        onLine: false,
      });
      await db.insert(shopAdminAudit).values({
        actorSubjectId: "staff-1",
        capability: "refund.write",
        action: "request_refund",
        targetType: "shop_refund",
        targetId: gesture,
        afterJson: JSON.stringify({ reason: "goodwill" }),
      });
      await holdWithOldFlag(handedOver);

      const baseline = (
        await runRefundReviewBackfill(db, { apply: false, operatorSubjectId: OPERATOR })
      ).counts;

      // Dry run: counts only, and nothing is written.
      const dry = await runRefundReviewBackfill(db, { apply: false, operatorSubjectId: OPERATOR });
      expect(dry.dryRun).toBe(true);
      expect(dry.counts).toEqual(baseline);
      expect(dry.counts.payouts).toBeGreaterThanOrEqual(2);
      expect(Object.keys(dry)).toEqual(["dryRun", "counts"]);
      expect((await waiting.payout()).blockedReason).toBe("refund_review");
      expect(await waiting.adjustments()).toHaveLength(0);
      expect(await handedOver.adjustments()).toHaveLength(0);
      expect(await auditCount(waiting.payoutId)).toBe(0);

      // A run.
      const run = await runRefundReviewBackfill(db, { apply: true, operatorSubjectId: OPERATOR });
      expect(run.dryRun).toBe(false);
      expect(run.counts).toEqual(baseline);

      expect((await waiting.adjustmentFor(succeeded))?.status).toBe("to_review");
      expect((await waiting.adjustmentFor(failed))?.status).toBe("refund_failed");
      // A refund whose purpose was never recorded has no default split: the reviewer chooses.
      expect((await waiting.adjustmentFor(succeeded))?.defaultArtistPence).toBeNull();
      const waitingPayout = await waiting.payout();
      expect(waitingPayout.blockedReason).toBe("pending_possession");
      expect(waitingPayout.status).toBe("pending_refund_period");
      expect(waitingPayout.refundedPence).toBe(0);
      expect(waitingPayout.netPence).toBe(waitingPayout.grossPence);
      expect(await waiting.heldForRefund()).toBe(true);
      expect(await auditCount(waiting.payoutId)).toBe(1);

      const gestureAdjustment = await handedOver.adjustmentFor(gesture);
      expect(gestureAdjustment?.status).toBe("to_review");
      expect(gestureAdjustment).toMatchObject({
        defaultArtistPence: 0,
        defaultDeliveryPence: 0,
        defaultGoodwillPence: 700,
      });
      expect((await handedOver.refund(gesture)).purpose).toBe("goodwill");
      const handedOverPayout = await handedOver.payout();
      expect(handedOverPayout.blockedReason).toBeNull();
      expect(handedOverPayout.cancellationPeriodEndsAt?.toISOString()).toBe(
        PERIOD_ENDS_AT.toISOString(),
      );
      expect(handedOverPayout.payoutDueAt.getTime()).toBeGreaterThanOrEqual(
        PERIOD_ENDS_AT.getTime(),
      );
      expect(await handedOver.heldForRefund()).toBe(true);

      // A re-run finds nothing and writes nothing.
      const before = await waiting.adjustments();
      const again = await runRefundReviewBackfill(db, { apply: true, operatorSubjectId: OPERATOR });
      expect(again.counts.payouts).toBe(0);
      const afterDry = await runRefundReviewBackfill(db, {
        apply: false,
        operatorSubjectId: OPERATOR,
      });
      expect(afterDry.counts.payouts).toBe(0);
      expect(await waiting.adjustments()).toEqual(before);
      expect(await handedOver.adjustments()).toHaveLength(1);
      expect(await auditCount(waiting.payoutId)).toBe(1);
      expect(await auditCount(handedOver.payoutId)).toBe(1);
      const stored = await db
        .select({ id: shopPayoutRefundAdjustment.id })
        .from(shopPayoutRefundAdjustment)
        .where(eq(shopPayoutRefundAdjustment.payoutId, waiting.payoutId));
      expect(stored).toHaveLength(2);
    });

    it("leaves paid payouts, and payouts held for anything else, alone", async () => {
      const paid = await createRefundWorld(db, "backfill-paid", { payoutStatus: "paid" });
      await addRefund(paid, { status: "succeeded", amountPence: 1_000, onLine: true });
      await db
        .update(shopPayoutLedger)
        .set({ blockedReason: "refund_review" })
        .where(eq(shopPayoutLedger.id, paid.payoutId));
      const other = await createRefundWorld(db, "backfill-other-hold", {
        payoutStatus: "pending_refund_period",
        blockedReason: "pending_possession",
      });
      await addRefund(other, { status: "succeeded", amountPence: 1_000, onLine: true });

      await runRefundReviewBackfill(db, { apply: true, operatorSubjectId: OPERATOR });

      expect((await paid.payout()).blockedReason).toBe("refund_review");
      expect(await paid.adjustments()).toHaveLength(0);
      expect((await other.payout()).blockedReason).toBe("pending_possession");
      expect(await other.adjustments()).toHaveLength(0);
      // The paid payout is not left to a later run either: put it back for the other tests.
      await db
        .update(shopPayoutLedger)
        .set({ blockedReason: null })
        .where(eq(shopPayoutLedger.id, paid.payoutId));
    });
  },
);
