import type { OpenAdjustment, ReviewablePayout } from "../../domain/refund-review.js";
import type { RefundSplit } from "../../domain/refund-split.js";

/** A payout of an order, locked for the review, with who it is paid to. */
export type PayoutForReview = ReviewablePayout & {
  payoutId: string;
  orderId: string;
  payeeName: string;
};

export type OpenAdjustmentRecord = OpenAdjustment & {
  refundId: string;
};

export type ReviewedAdjustmentWrite = {
  adjustmentId: string;
  /** The version the reviewer saw; the write is refused if the row has moved on. */
  version: number;
  split: RefundSplit;
};

export type PayoutAfterReview = {
  status: string;
  refundedPence: number;
  netPence: number;
  /** Something still stops the payout moving on: another refund, a dispute, or another block. */
  held: boolean;
};

/** What the review does to the payout row itself, decided by the rules and carried out here. */
export type PayoutOutcome =
  /** Not yet paid: the net is rewritten to the confirmed artist parts. */
  | { kind: "rewrite_net" }
  /** Not yet paid and the artist parts reach what the artist would be paid: cancelled as refunded. */
  | { kind: "cancel" }
  /** Already paid: the net it was paid at stays; an amount is owed back, recovered by hand. */
  | { kind: "owed_back" }
  /**
   * Already paid and, as confirmed, the refunds owe nothing back. The owed-back mark is taken off
   * only when nothing else keeps it: a dispute lost on the order, or other refund amounts owed.
   */
  | { kind: "recheck_owed_back" }
  /** Already paid and nothing to recover. */
  | { kind: "none" };

/** Everything the review reads and writes in the database. SQL only: the rules live in the service. */
export type PayoutRefundReviewRepository = {
  /**
   * Locks every payout of the payout's order, in id order (the same order refund settlement
   * takes them), and returns this one; null when it does not exist or has no order.
   */
  lockPayout(payoutId: string): Promise<PayoutForReview | null>;
  /** The refunds on the payout that are waiting for review. */
  openAdjustments(payoutId: string): Promise<OpenAdjustmentRecord[]>;
  /**
   * Marks the adjustments reviewed with their split. Returns false, having written nothing a
   * caller may keep, when any of them changed since the reviewer saw it.
   */
  markReviewed(input: {
    reviews: readonly ReviewedAdjustmentWrite[];
    note: string | null;
    reviewerSubjectId: string;
    now: Date;
  }): Promise<boolean>;
  applyOutcome(payoutId: string, outcome: PayoutOutcome): Promise<void>;
  payoutAfterReview(payoutId: string): Promise<PayoutAfterReview>;
};
