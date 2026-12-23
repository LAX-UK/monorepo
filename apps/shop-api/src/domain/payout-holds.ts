/** What is holding a payout, as the facts the readers find: no wording, no database. */
export type PayoutHoldFacts = {
  /** `shop_payout_ledger.blocked_reason`. */
  blockedReason: string | null;
  /** Statuses of the payout's refund adjustments. */
  refundAdjustmentStatuses: readonly string[];
  /** The order has a dispute that is still open. */
  openDispute: boolean;
  /** The order has a dispute Stripe closed without a ruling: it stays held until staff decide. */
  disputeClosedForReview: boolean;
};

/** Refund adjustment statuses that hold a payout: the refund is not yet settled and reviewed. */
export const HOLDING_REFUND_ADJUSTMENT_STATUSES = [
  "waiting_for_refund",
  "refund_failed",
  "to_review",
] as const;

const BLOCKED_REASON_HOLDS: Readonly<Record<string, string>> = {
  pending_possession: "Waiting for delivery",
  refund_review: "Refund review",
  dispute: "Dispute",
  cancellation: "Cancellation",
  clawback: "Owed back",
  print_swapped: "Print swapped",
};

const REFUND_ADJUSTMENT_HOLDS: Readonly<Record<string, string>> = {
  waiting_for_refund: "Refund in progress",
  refund_failed: "Refund failed",
  to_review: "Refund review",
};

/** The order staff read the reasons in. */
const HOLD_ORDER = [
  "Waiting for delivery",
  "Refund in progress",
  "Refund failed",
  "Refund review",
  "Dispute",
  "Dispute review",
  "Cancellation",
  "Owed back",
  "Print swapped",
] as const;

/**
 * Every reason a payout is held, in words staff read, each once and in a fixed order. Reasons
 * come from the payout's own block, its refund adjustments and its order's dispute, so one hold
 * never hides another. A payout nothing holds has none.
 */
export function describePayoutHolds(facts: PayoutHoldFacts): string[] {
  const found = new Set<string>();
  const blocked = facts.blockedReason ? BLOCKED_REASON_HOLDS[facts.blockedReason] : undefined;
  if (blocked) found.add(blocked);
  if (facts.openDispute) found.add("Dispute");
  if (facts.disputeClosedForReview) found.add("Dispute review");
  for (const status of facts.refundAdjustmentStatuses) {
    const hold = REFUND_ADJUSTMENT_HOLDS[status];
    if (hold) found.add(hold);
  }
  return HOLD_ORDER.filter((hold) => found.has(hold));
}
