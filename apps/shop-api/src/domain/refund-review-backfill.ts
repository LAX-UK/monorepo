/*
 * The one-off backfill for payouts held by the old refund review flag
 * (docs/design/shop-partial-refund-review.md). Pure planning: what each held payout needs, from
 * the facts the reader finds. No database, no personal data.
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

export type PlannedAdjustmentStatus = "to_review" | "refund_failed" | "waiting_for_refund";

export type PayoutBackfillPlan = {
  payoutId: string;
  /** Refunds that get an adjustment on this payout, with the status it starts in. */
  adjustments: { refundId: string; status: PlannedAdjustmentStatus }[];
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

export function adjustmentStatusForBackfill(status: BackfillRefundStatus): PlannedAdjustmentStatus {
  switch (status) {
    case "succeeded":
      return "to_review";
    case "failed":
      return "refund_failed";
    default:
      return "waiting_for_refund";
  }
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
    adjustments: open.map((refund) => ({
      refundId: refund.id,
      status: adjustmentStatusForBackfill(refund.status),
    })),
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

/** What a run reports: counts only, never who or what was refunded. */
export type BackfillCounts = {
  payouts: number;
  adjustmentsToReview: number;
  adjustmentsRefundFailed: number;
  adjustmentsWaitingForRefund: number;
  refundsMarkedGoodwill: number;
  alreadyAdjusted: number;
  possessionBlockRestored: number;
  blockCleared: number;
  periodSet: number;
  periodMissing: number;
};

export function emptyBackfillCounts(): BackfillCounts {
  return {
    payouts: 0,
    adjustmentsToReview: 0,
    adjustmentsRefundFailed: 0,
    adjustmentsWaitingForRefund: 0,
    refundsMarkedGoodwill: 0,
    alreadyAdjusted: 0,
    possessionBlockRestored: 0,
    blockCleared: 0,
    periodSet: 0,
    periodMissing: 0,
  };
}

export function countBackfillPlans(plans: readonly PayoutBackfillPlan[]): BackfillCounts {
  const counts = emptyBackfillCounts();
  for (const plan of plans) {
    counts.payouts += 1;
    for (const adjustment of plan.adjustments) {
      if (adjustment.status === "to_review") counts.adjustmentsToReview += 1;
      else if (adjustment.status === "refund_failed") counts.adjustmentsRefundFailed += 1;
      else counts.adjustmentsWaitingForRefund += 1;
    }
    counts.refundsMarkedGoodwill += plan.goodwillRefundIds.length;
    counts.alreadyAdjusted += plan.alreadyAdjusted;
    if (plan.blockedReasonAfter === "pending_possession") counts.possessionBlockRestored += 1;
    else counts.blockCleared += 1;
    if (plan.setCancellationPeriod) counts.periodSet += 1;
    if (plan.periodMissing) counts.periodMissing += 1;
  }
  return counts;
}
