import type { Database } from "@auction/db";
import {
  shopAdminAudit,
  shopFulfilment,
  shopOrder,
  shopOrderLine,
  shopPayoutLedger,
  shopPayoutRefundAdjustment,
  shopRefund,
} from "@auction/db/schema";
import { computePayoutDueAt } from "@auction/shop-domain";
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import {
  type BackfillCounts,
  type BackfillPayoutFacts,
  type BackfillRefundFacts,
  type PayoutBackfillPlan,
  countBackfillPlans,
  emptyBackfillCounts,
  isBackfillCandidate,
  planPayoutBackfill,
} from "../domain/refund-review-backfill.js";
import { reconcileRefundAdjustments } from "./refund-adjustments.js";
import { insertShopAdminAudit } from "./shop-admin-audit.js";

/*
 * One-off backfill for payouts the old refund review flag left held for good
 * (docs/design/shop-partial-refund-review.md). Each such payout gets the refund adjustments it
 * would have had, waiting for review, and the hold it lost to the flag comes back. Re-running
 * finds nothing: the flag is gone from every payout it has handled.
 */

const OLD_REFUND_REVIEW_FLAG = "refund_review";
const AUDIT_TARGET = "shop_payout_ledger";

export type RefundReviewBackfillResult = {
  dryRun: boolean;
  counts: BackfillCounts;
};

type Reader = Pick<Database, "select">;

async function loadFacts(db: Reader, payoutId: string): Promise<BackfillPayoutFacts | null> {
  const [payout] = await db
    .select({
      id: shopPayoutLedger.id,
      orderLineId: shopPayoutLedger.orderLineId,
      status: shopPayoutLedger.status,
      blockedReason: shopPayoutLedger.blockedReason,
      cancellationPeriodEndsAt: shopPayoutLedger.cancellationPeriodEndsAt,
    })
    .from(shopPayoutLedger)
    .where(eq(shopPayoutLedger.id, payoutId))
    .limit(1);
  if (!payout?.orderLineId) return null;

  const [line] = await db
    .select({ orderId: shopOrderLine.orderId })
    .from(shopOrderLine)
    .where(eq(shopOrderLine.id, payout.orderLineId))
    .limit(1);
  if (!line) return null;

  const [order] = await db
    .select({ refundPeriodEndsAt: shopOrder.refundPeriodEndsAt })
    .from(shopOrder)
    .where(eq(shopOrder.id, line.orderId))
    .limit(1);
  const [handedOver] = await db
    .select({ id: shopFulfilment.id })
    .from(shopFulfilment)
    .where(and(eq(shopFulfilment.orderId, line.orderId), isNotNull(shopFulfilment.possessionAt)))
    .limit(1);

  const refunds = await db
    .select({
      id: shopRefund.id,
      orderLineId: shopRefund.orderLineId,
      status: shopRefund.status,
      purpose: shopRefund.purpose,
    })
    .from(shopRefund)
    .where(eq(shopRefund.orderId, line.orderId))
    .orderBy(asc(shopRefund.createdAt), asc(shopRefund.id));
  const refundIds = refunds.map((refund) => refund.id);
  const adjusted = new Set(
    refundIds.length === 0
      ? []
      : (
          await db
            .select({ refundId: shopPayoutRefundAdjustment.refundId })
            .from(shopPayoutRefundAdjustment)
            .where(
              and(
                eq(shopPayoutRefundAdjustment.payoutId, payoutId),
                inArray(shopPayoutRefundAdjustment.refundId, refundIds),
              ),
            )
        ).map((row) => row.refundId),
  );
  const reasons = await auditReasons(db, refundIds);

  return {
    id: payout.id,
    orderLineId: payout.orderLineId,
    status: payout.status,
    blockedReason: payout.blockedReason,
    cancellationPeriodEndsAt: payout.cancellationPeriodEndsAt,
    possessionRecorded: handedOver !== undefined,
    orderRefundPeriodEndsAt: order?.refundPeriodEndsAt ?? null,
    refunds: refunds.map(
      (refund): BackfillRefundFacts => ({
        id: refund.id,
        orderLineId: refund.orderLineId,
        status: refund.status,
        purpose: refund.purpose,
        auditReason: reasons.get(refund.id) ?? null,
        hasAdjustment: adjusted.has(refund.id),
      }),
    ),
  };
}

/** The reason staff chose when they requested each refund, from the request's audit entry. */
async function auditReasons(
  db: Reader,
  refundIds: readonly string[],
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  if (refundIds.length === 0) return found;
  const rows = await db
    .select({ targetId: shopAdminAudit.targetId, afterJson: shopAdminAudit.afterJson })
    .from(shopAdminAudit)
    .where(
      and(
        eq(shopAdminAudit.action, "request_refund"),
        eq(shopAdminAudit.targetType, "shop_refund"),
        inArray(shopAdminAudit.targetId, [...refundIds]),
      ),
    );
  for (const row of rows) {
    if (!row.afterJson) continue;
    try {
      const parsed: unknown = JSON.parse(row.afterJson);
      const reason =
        parsed && typeof parsed === "object" ? (parsed as { reason?: unknown }).reason : undefined;
      if (typeof reason === "string") found.set(row.targetId, reason);
    } catch {
      // An audit entry that does not parse says nothing about the reason.
    }
  }
  return found;
}

async function candidatePayoutIds(db: Reader): Promise<string[]> {
  const rows = await db
    .select({
      id: shopPayoutLedger.id,
      status: shopPayoutLedger.status,
      blockedReason: shopPayoutLedger.blockedReason,
    })
    .from(shopPayoutLedger)
    .where(
      and(
        eq(shopPayoutLedger.blockedReason, OLD_REFUND_REVIEW_FLAG),
        inArray(shopPayoutLedger.status, ["pending_refund_period", "due"]),
      ),
    )
    .orderBy(asc(shopPayoutLedger.id));
  return rows.filter(isBackfillCandidate).map((row) => row.id);
}

/** Works out what a run would do, without writing anything. */
export async function planRefundReviewBackfill(db: Database): Promise<PayoutBackfillPlan[]> {
  const plans: PayoutBackfillPlan[] = [];
  for (const payoutId of await candidatePayoutIds(db)) {
    const facts = await loadFacts(db, payoutId);
    if (facts && isBackfillCandidate(facts)) plans.push(planPayoutBackfill(facts));
  }
  return plans;
}

/** Handles one payout in one transaction. Returns null when it is no longer a candidate. */
async function applyPayout(
  db: Database,
  payoutId: string,
  operatorSubjectId: string,
): Promise<PayoutBackfillPlan | null> {
  return db.transaction(async (tx) => {
    const session = tx as Database;
    const [locked] = await session
      .select({ id: shopPayoutLedger.id })
      .from(shopPayoutLedger)
      .where(
        and(
          eq(shopPayoutLedger.id, payoutId),
          eq(shopPayoutLedger.blockedReason, OLD_REFUND_REVIEW_FLAG),
          inArray(shopPayoutLedger.status, ["pending_refund_period", "due"]),
        ),
      )
      .for("update")
      .limit(1);
    if (!locked) return null;

    const facts = await loadFacts(session, payoutId);
    if (!facts) return null;
    const plan = planPayoutBackfill(facts);

    if (plan.goodwillRefundIds.length > 0) {
      await session
        .update(shopRefund)
        .set({ purpose: "goodwill" })
        .where(
          and(inArray(shopRefund.id, plan.goodwillRefundIds), eq(shopRefund.purpose, "not_stated")),
        );
    }
    for (const { refundId } of plan.adjustments) {
      await reconcileRefundAdjustments(session, refundId);
    }

    const periodEndsAt = plan.setCancellationPeriod ? facts.orderRefundPeriodEndsAt : null;
    await session
      .update(shopPayoutLedger)
      .set({
        blockedReason: plan.blockedReasonAfter,
        ...(periodEndsAt
          ? {
              cancellationPeriodEndsAt: periodEndsAt,
              payoutDueAt: computePayoutDueAt(periodEndsAt),
            }
          : {}),
      })
      .where(
        and(
          eq(shopPayoutLedger.id, payoutId),
          eq(shopPayoutLedger.blockedReason, OLD_REFUND_REVIEW_FLAG),
        ),
      );
    await insertShopAdminAudit(session, {
      actorSubjectId: operatorSubjectId,
      capability: "payout.mark_paid",
      action: "payout.refund_review_backfilled",
      targetType: AUDIT_TARGET,
      targetId: payoutId,
      beforeJson: { blockedReason: OLD_REFUND_REVIEW_FLAG },
      afterJson: {
        blockedReason: plan.blockedReasonAfter,
        adjustmentsCreated: plan.adjustments.length,
        refundsMarkedGoodwill: plan.goodwillRefundIds.length,
        cancellationPeriodSet: periodEndsAt !== null,
      },
    });
    return plan;
  });
}

/**
 * Dry run (the default) reports what would change; `apply` writes it, one transaction per
 * payout. Both report counts only.
 */
export async function runRefundReviewBackfill(
  db: Database,
  options: { apply: boolean; operatorSubjectId: string },
): Promise<RefundReviewBackfillResult> {
  if (!options.apply) {
    return { dryRun: true, counts: countBackfillPlans(await planRefundReviewBackfill(db)) };
  }
  const done: PayoutBackfillPlan[] = [];
  for (const payoutId of await candidatePayoutIds(db)) {
    const plan = await applyPayout(db, payoutId, options.operatorSubjectId);
    if (plan) done.push(plan);
  }
  return {
    dryRun: false,
    counts: done.length === 0 ? emptyBackfillCounts() : countBackfillPlans(done),
  };
}
