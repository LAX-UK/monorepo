/*
 * The one-off backfill for payouts held by the old refund review flag
 * (docs/design/shop-partial-refund-review.md). Pure planning and counting: which refunds to
 * hand to the refund settlement code for each held payout, and what a run reports. The rows a
 * run writes come from that code, so the counts are taken from what it wrote, never from this
 * plan. No database, no personal data.
 */

export type BackfillRefundStatus = "pending" | "succeeded" | "failed" | "cancelled";

export type BackfillRefundFacts = {
  id: string;
  /** The item the refund was made for; null for a refund of the order. */
  orderLineId: string | null;
  status: BackfillRefundStatus;
  /** `shop_refund.purpose` as it stands; refunds made before the purpose was recorded are `not_stated`. */
  purpose: string;
  /** The reason staff chose when they made the refund, from the audit entry; null when none. */
  auditReason: string | null;
  /** The payout already has an adjustment for this refund. */
  hasAdjustment: boolean;
};

export type BackfillPayoutFacts = {
  id: string;
  orderLineId: string | null;
  status: string;
  blockedReason: string | null;
  cancellationPeriodEndsAt: Date | null;
  /** The order has a fulfilment with a possession date. */
  possessionRecorded: boolean;
  /** The order's refund period end, set when possession was recorded. */
  orderRefundPeriodEndsAt: Date | null;
  refunds: readonly BackfillRefundFacts[];
};

export type PayoutBackfillPlan = {
  payoutId: string;
  /**
   * Refunds handed to the refund settlement code for this payout: those that touch it and have
   * no adjustment on it yet. What that code writes (it skips LAX and cancelled payouts and
   * refunds with no share of this item, and also writes rows on the order's other artist
   * payouts) is reported from the rows it returns, not from this list.
   */
  refundIdsToReconcile: string[];
  /** Refunds whose purpose becomes goodwill: no item, and staff gave the reason goodwill. */
  goodwillRefundIds: string[];
  /** Refunds that already have an adjustment here: left alone. */
  alreadyAdjusted: number;
  /** `blockedReason` after the run: waiting for delivery, or nothing once the item is handed over. */
  blockedReasonAfter: "pending_possession" | null;
  /** The cancellation period and due date are set from the order, as recording possession does. */
  setCancellationPeriod: boolean;
  /** Handed over, but the order has no refund period end to take: the period stays empty. */
  periodMissing: boolean;
};

/** Payouts the backfill looks at: held by the old flag and not yet paid or cancelled. */
export function isBackfillCandidate(payout: {
  status: string;
  blockedReason: string | null;
}): boolean {
  return (
    payout.blockedReason === "refund_review" &&
    (payout.status === "pending_refund_period" || payout.status === "due")
  );
}

/** A refund touches a payout when it was made for the payout's item, or for the order as a whole. */
export function refundTouchesPayout(
  refund: Pick<BackfillRefundFacts, "orderLineId" | "purpose" | "status">,
  payoutLineId: string | null,
): boolean {
  if (refund.status === "cancelled" || refund.purpose === "frame") return false;
  return refund.orderLineId === null || refund.orderLineId === payoutLineId;
}

/** A refund of the order that staff made as a goodwill gesture is goodwill, not an unknown refund. */
export function isGoodwillRefund(refund: BackfillRefundFacts): boolean {
  return (
    refund.purpose === "not_stated" &&
    refund.orderLineId === null &&
    refund.auditReason === "goodwill"
  );
}

export function planPayoutBackfill(payout: BackfillPayoutFacts): PayoutBackfillPlan {
  const touching = payout.refunds.filter((refund) =>
    refundTouchesPayout(refund, payout.orderLineId),
  );
  const open = touching.filter((refund) => !refund.hasAdjustment);
  const needsPeriod =
    payout.possessionRecorded &&
    payout.cancellationPeriodEndsAt === null &&
    payout.orderRefundPeriodEndsAt !== null;
  return {
    payoutId: payout.id,
    refundIdsToReconcile: open.map((refund) => refund.id),
    goodwillRefundIds: open.filter(isGoodwillRefund).map((refund) => refund.id),
    alreadyAdjusted: touching.length - open.length,
    blockedReasonAfter: payout.possessionRecorded ? null : "pending_possession",
    setCancellationPeriod: needsPeriod,
    periodMissing:
      payout.possessionRecorded &&
      payout.cancellationPeriodEndsAt === null &&
      payout.orderRefundPeriodEndsAt === null,
  };
}

/** A refund adjustment row the settlement code wrote during the backfill. */
export type CreatedAdjustment = { payoutId: string; status: string };

/** What happened to the old flag on a payout the backfill handled. */
export type FlagOutcome =
  /** Waiting for delivery: the hold the flag replaced is back. */
  | "possession_block_restored"
  /** Handed over: the block is cleared. */
  | "block_cleared"
  /** The refunds settled the payout (item refunded in full): it was cancelled and lost the flag. */
  | "replaced_by_refund";

/** What handling one flagged payout actually did. */
export type PayoutBackfillOutcome = {
  payoutId: string;
  plan: PayoutBackfillPlan;
  /** Every adjustment row written while handling it, on this payout or any other of the order. */
  created: readonly CreatedAdjustment[];
  flag: FlagOutcome;
  periodSet: boolean;
};

/** What a run reports: counts only, never who or what was refunded. */
export type BackfillCounts = {
  /** Flagged payouts handled. */
  payouts: number;
  /** Adjustment rows written, on any payout of the affected orders. */
  adjustmentsToReview: number;
  adjustmentsRefundFailed: number;
  adjustmentsWaitingForRefund: number;
  /** Of those rows, how many went to artist payouts other than the flagged one. */
  adjustmentsOnOtherPayouts: number;
  /** Payouts, other than the flagged ones being handled, that got at least one row. */
  otherPayoutsReached: number;
  refundsMarkedGoodwill: number;
  alreadyAdjusted: number;
  possessionBlockRestored: number;
  blockCleared: number;
  /** Payouts the refunds settled in full, so the flag went with the cancellation. */
  cancelledByRefund: number;
  periodSet: number;
  periodMissing: number;
};

export function emptyBackfillCounts(): BackfillCounts {
  return {
    payouts: 0,
    adjustmentsToReview: 0,
    adjustmentsRefundFailed: 0,
    adjustmentsWaitingForRefund: 0,
    adjustmentsOnOtherPayouts: 0,
    otherPayoutsReached: 0,
    refundsMarkedGoodwill: 0,
    alreadyAdjusted: 0,
    possessionBlockRestored: 0,
    blockCleared: 0,
    cancelledByRefund: 0,
    periodSet: 0,
    periodMissing: 0,
  };
}

/** Rows written on payouts other than the flagged one, grouped by payout. */
export function otherPayoutRows(outcome: PayoutBackfillOutcome): Map<string, number> {
  const rows = new Map<string, number>();
  for (const row of outcome.created) {
    if (row.payoutId === outcome.payoutId) continue;
    rows.set(row.payoutId, (rows.get(row.payoutId) ?? 0) + 1);
  }
  return rows;
}

export function countBackfillOutcomes(outcomes: readonly PayoutBackfillOutcome[]): BackfillCounts {
  const counts = emptyBackfillCounts();
  const reached = new Set<string>();
  const handled = new Set(outcomes.map((outcome) => outcome.payoutId));
  for (const outcome of outcomes) {
    counts.payouts += 1;
    for (const row of outcome.created) {
      if (row.status === "to_review") counts.adjustmentsToReview += 1;
      else if (row.status === "refund_failed") counts.adjustmentsRefundFailed += 1;
      else counts.adjustmentsWaitingForRefund += 1;
      if (row.payoutId !== outcome.payoutId) {
        counts.adjustmentsOnOtherPayouts += 1;
        if (!handled.has(row.payoutId)) reached.add(row.payoutId);
      }
    }
    counts.refundsMarkedGoodwill += outcome.plan.goodwillRefundIds.length;
    counts.alreadyAdjusted += outcome.plan.alreadyAdjusted;
    if (outcome.flag === "possession_block_restored") counts.possessionBlockRestored += 1;
    else if (outcome.flag === "block_cleared") counts.blockCleared += 1;
    else counts.cancelledByRefund += 1;
    if (outcome.periodSet) counts.periodSet += 1;
    if (outcome.plan.periodMissing) counts.periodMissing += 1;
  }
  counts.otherPayoutsReached = reached.size;
  return counts;
}
