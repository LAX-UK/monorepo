import type { Database } from "@auction/db";
import {
  shopOrderLine,
  shopParty,
  shopPayoutLedger,
  shopPayoutRefundAdjustment,
} from "@auction/db/schema";
import { and, asc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import type {
  OpenAdjustmentRecord,
  PayoutAfterReview,
  PayoutForReview,
  PayoutOutcome,
  PayoutRefundReviewRepository,
  ReviewedAdjustmentWrite,
} from "../application/ports/payout-refund-review.repository.js";
import { payoutHasOpenDispute } from "./payout-dispute-guard.js";
import { payoutHasRefundToReview } from "./payout-refund-guard.js";
import {
  lockOrderPayouts,
  payoutOwesBack,
  recomputePayoutRefunded,
  voidOpenAdjustmentsForPayout,
} from "./refund-adjustments.js";

/** Drizzle implementation of the refund review's reads and writes, inside the caller's transaction. */
export function createDrizzlePayoutRefundReviewRepository(
  db: Database,
): PayoutRefundReviewRepository {
  return {
    async lockPayout(payoutId): Promise<PayoutForReview | null> {
      const [target] = await db
        .select({ orderId: shopOrderLine.orderId })
        .from(shopPayoutLedger)
        .innerJoin(shopOrderLine, eq(shopOrderLine.id, shopPayoutLedger.orderLineId))
        .where(eq(shopPayoutLedger.id, payoutId))
        .limit(1);
      if (!target) return null;
      await lockOrderPayouts(db, target.orderId);

      const [row] = await db
        .select({
          status: shopPayoutLedger.status,
          version: shopPayoutLedger.version,
          blockedReason: shopPayoutLedger.blockedReason,
          grossPence: shopPayoutLedger.grossPence,
          deductionsPence: shopPayoutLedger.deductionsPence,
          refundedPence: shopPayoutLedger.refundedPence,
          payeeName: shopParty.displayName,
        })
        .from(shopPayoutLedger)
        .innerJoin(shopParty, eq(shopParty.id, shopPayoutLedger.ownerPartyId))
        .where(eq(shopPayoutLedger.id, payoutId))
        .limit(1);
      if (!row) return null;
      const [reviewed] = await db
        .select({
          pence: sql<number>`coalesce(sum(${shopPayoutRefundAdjustment.artistPence}), 0)::int`,
        })
        .from(shopPayoutRefundAdjustment)
        .where(
          and(
            eq(shopPayoutRefundAdjustment.payoutId, payoutId),
            inArray(shopPayoutRefundAdjustment.status, ["reviewed", "applied"]),
          ),
        );
      return {
        payoutId,
        orderId: target.orderId,
        payeeName: row.payeeName,
        status: row.status,
        version: row.version,
        blockedReason: row.blockedReason,
        grossPence: row.grossPence,
        deductionsPence: row.deductionsPence,
        refundedPence: row.refundedPence,
        reviewedArtistPence: reviewed?.pence ?? 0,
      };
    },

    async openAdjustments(payoutId): Promise<OpenAdjustmentRecord[]> {
      const rows = await db
        .select()
        .from(shopPayoutRefundAdjustment)
        .where(
          and(
            eq(shopPayoutRefundAdjustment.payoutId, payoutId),
            eq(shopPayoutRefundAdjustment.status, "to_review"),
          ),
        )
        .orderBy(asc(shopPayoutRefundAdjustment.createdAt), asc(shopPayoutRefundAdjustment.id));
      return rows.map((row) => ({
        adjustmentId: row.id,
        refundId: row.refundId,
        version: row.version,
        sharePence: row.sharePence,
        defaultSplit:
          row.defaultArtistPence === null ||
          row.defaultDeliveryPence === null ||
          row.defaultGoodwillPence === null
            ? null
            : {
                artistPence: row.defaultArtistPence,
                deliveryPence: row.defaultDeliveryPence,
                goodwillPence: row.defaultGoodwillPence,
              },
      }));
    },

    async markReviewed(input): Promise<boolean> {
      for (const review of input.reviews satisfies readonly ReviewedAdjustmentWrite[]) {
        const updated = await db
          .update(shopPayoutRefundAdjustment)
          .set({
            status: "reviewed",
            artistPence: review.split.artistPence,
            deliveryPence: review.split.deliveryPence,
            goodwillPence: review.split.goodwillPence,
            reviewedBySubjectId: input.reviewerSubjectId,
            reviewedAt: input.now,
            reviewNote: input.note,
            version: review.version + 1,
            updatedAt: input.now,
          })
          .where(
            and(
              eq(shopPayoutRefundAdjustment.id, review.adjustmentId),
              eq(shopPayoutRefundAdjustment.version, review.version),
              eq(shopPayoutRefundAdjustment.status, "to_review"),
            ),
          )
          .returning({ id: shopPayoutRefundAdjustment.id });
        if (updated.length !== 1) return false;
      }
      return true;
    },

    async applyOutcome(payoutId, outcome: PayoutOutcome): Promise<void> {
      const bumpVersion = { version: sql`${shopPayoutLedger.version} + 1` };
      switch (outcome.kind) {
        case "none":
          return;
        case "owed_back":
          await db
            .update(shopPayoutLedger)
            .set({ blockedReason: "clawback", ...bumpVersion })
            .where(and(eq(shopPayoutLedger.id, payoutId), eq(shopPayoutLedger.status, "paid")));
          return;
        case "recheck_owed_back": {
          // `clawback` has other causes (a dispute lost on the order), so the mark comes off only
          // when no source of money owed back remains.
          if (await payoutOwesBack(db, payoutId)) return;
          await db
            .update(shopPayoutLedger)
            .set({ blockedReason: null, ...bumpVersion })
            .where(
              and(
                eq(shopPayoutLedger.id, payoutId),
                eq(shopPayoutLedger.status, "paid"),
                eq(shopPayoutLedger.blockedReason, "clawback"),
              ),
            );
          return;
        }
        case "rewrite_net":
          await recomputePayoutRefunded(db, payoutId);
          await db
            .update(shopPayoutLedger)
            .set(bumpVersion)
            .where(eq(shopPayoutLedger.id, payoutId));
          return;
        case "cancel": {
          await recomputePayoutRefunded(db, payoutId);
          const cancelled = await db
            .update(shopPayoutLedger)
            .set({ status: "cancelled", blockedReason: "refund", ...bumpVersion })
            .where(
              and(
                eq(shopPayoutLedger.id, payoutId),
                inArray(shopPayoutLedger.status, ["pending_refund_period", "due"]),
              ),
            )
            .returning({ id: shopPayoutLedger.id });
          // A cancelled payout has nothing left to wait for: other refunds still on their way
          // would otherwise stay open on it for good.
          if (cancelled.length > 0) {
            await voidOpenAdjustmentsForPayout(db, payoutId, "refunded_in_full");
          }
          return;
        }
      }
    },

    async payoutAfterReview(payoutId): Promise<PayoutAfterReview> {
      const [row] = await db
        .select({
          status: shopPayoutLedger.status,
          refundedPence: shopPayoutLedger.refundedPence,
          netPence: shopPayoutLedger.netPence,
          held: sql<boolean>`(
            ${shopPayoutLedger.status} in ('pending_refund_period', 'due')
            and (${or(
              payoutHasRefundToReview(db),
              payoutHasOpenDispute(db),
              isNotNull(shopPayoutLedger.blockedReason),
            )})
          )`,
        })
        .from(shopPayoutLedger)
        .where(eq(shopPayoutLedger.id, payoutId))
        .limit(1);
      if (!row) throw new Error(`Payout ${payoutId} disappeared during its review`);
      return row;
    },
  };
}
