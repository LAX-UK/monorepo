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
  type CreatedAdjustment,
  type FlagOutcome,
  type PayoutBackfillOutcome,
  countBackfillOutcomes,
  isBackfillCandidate,
  otherPayoutRows,
  planPayoutBackfill,
} from "../domain/refund-review-backfill.js";
import { reconcileRefundAdjustments } from "./refund-adjustments.js";
import { insertShopAdminAudit } from "./shop-admin-audit.js";

/*
 * One-off backfill for payouts the old refund review flag left held for good
 * (docs/design/shop-partial-refund-review.md). Each such payout gets the refund adjustments it
 * would have had, waiting for review, and the hold it lost to the flag comes back. Re-running
 * finds nothing: the flag is gone from every payout it has handled.
 *
 * The rows come from `reconcileRefundAdjustments`, which has its own rules (it skips LAX and
 * cancelled payouts and refunds with no share of the item, and writes rows on every other artist
 * payout of the order too, paid or not, flagged or not). The counts and the audit entries are
 * taken from the rows it returns, so they say what was written. A dry run does the same work in
 * one transaction and rolls it back, so its counts are those of a real run.
 */

const OLD_REFUND_REVIEW_FLAG = "refund_review";
const AUDIT_TARGET = "shop_payout_ledger";
const AUDIT_CAPABILITY = "payout.mark_paid";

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

/** Thrown to end the dry run's transaction without committing anything. */
class DryRunRollback extends Error {
  constructor() {
    super("dry run rolled back");
  }
}

/**
 * Handles one payout inside the transaction it is given. Returns null when it is no longer a
 * candidate. The caller commits or rolls back.
 */
async function handlePayout(
  session: Database,
  payoutId: string,
  operatorSubjectId: string,
): Promise<PayoutBackfillOutcome | null> {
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
  const created: CreatedAdjustment[] = [];
  for (const refundId of plan.refundIdsToReconcile) {
    for (const row of await reconcileRefundAdjustments(session, refundId)) {
      created.push({ payoutId: row.payoutId, status: row.status });
    }
  }

  const periodEndsAt = plan.setCancellationPeriod ? facts.orderRefundPeriodEndsAt : null;
  const replaced = await session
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
    )
    .returning({ id: shopPayoutLedger.id });
  // When the refunds settled the payout in full it was cancelled and already lost the flag.
  const flag: FlagOutcome =
    replaced.length === 0
      ? "replaced_by_refund"
      : plan.blockedReasonAfter === null
        ? "block_cleared"
        : "possession_block_restored";
  const outcome: PayoutBackfillOutcome = {
    payoutId,
    plan,
    created,
    flag,
    periodSet: replaced.length > 0 && periodEndsAt !== null,
  };

  const [after] = await session
    .select({ status: shopPayoutLedger.status, blockedReason: shopPayoutLedger.blockedReason })
    .from(shopPayoutLedger)
    .where(eq(shopPayoutLedger.id, payoutId))
    .limit(1);
  const others = otherPayoutRows(outcome);
  await insertShopAdminAudit(session, {
    actorSubjectId: operatorSubjectId,
    capability: AUDIT_CAPABILITY,
    action: "payout.refund_review_backfilled",
    targetType: AUDIT_TARGET,
    targetId: payoutId,
    beforeJson: { blockedReason: OLD_REFUND_REVIEW_FLAG },
    afterJson: {
      status: after?.status ?? null,
      blockedReason: after?.blockedReason ?? null,
      adjustmentsCreated: created.filter((row) => row.payoutId === payoutId).length,
      adjustmentsCreatedOnOtherPayouts: sum(others),
      refundsMarkedGoodwill: plan.goodwillRefundIds.length,
      cancellationPeriodSet: outcome.periodSet,
    },
  });
  // Every other payout that got a row is held for review now: say so on that payout too.
  for (const [otherPayoutId, rows] of [...others].sort(([a], [b]) => a.localeCompare(b))) {
    await insertShopAdminAudit(session, {
      actorSubjectId: operatorSubjectId,
      capability: AUDIT_CAPABILITY,
      action: "payout.refund_review_backfill_added_adjustments",
      targetType: AUDIT_TARGET,
      targetId: otherPayoutId,
      afterJson: { adjustmentsCreated: rows, backfilledForPayoutId: payoutId },
    });
  }
  return outcome;
}

function sum(rows: ReadonlyMap<string, number>): number {
  let total = 0;
  for (const value of rows.values()) total += value;
  return total;
}

/**
 * Dry run (the default) does the real work in one transaction and rolls it back, so its counts
 * are what a run would report and nothing is kept; `apply` commits one transaction per payout.
 * Both report counts only.
 */
export async function runRefundReviewBackfill(
  db: Database,
  options: { apply: boolean; operatorSubjectId: string },
): Promise<RefundReviewBackfillResult> {
  const outcomes: PayoutBackfillOutcome[] = [];
  const payoutIds = await candidatePayoutIds(db);
  if (options.apply) {
    for (const payoutId of payoutIds) {
      const outcome = await db.transaction((tx) =>
        handlePayout(tx as Database, payoutId, options.operatorSubjectId),
      );
      if (outcome) outcomes.push(outcome);
    }
  } else {
    // One transaction for the whole dry run: rows the first payout's refunds write on the order's
    // other payouts are seen by the next, as in a real run.
    try {
      await db.transaction(async (tx) => {
        for (const payoutId of payoutIds) {
          const outcome = await handlePayout(tx as Database, payoutId, options.operatorSubjectId);
          if (outcome) outcomes.push(outcome);
        }
        throw new DryRunRollback();
      });
    } catch (error) {
      if (!(error instanceof DryRunRollback)) throw error;
    }
  }
  return { dryRun: !options.apply, counts: countBackfillOutcomes(outcomes) };
}
