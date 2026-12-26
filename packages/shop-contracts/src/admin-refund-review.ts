import "./contract-formats.js";
import { type Static, Type } from "@sinclair/typebox";

/** The reason finance gives when the split they confirm differs from the one proposed. */
export const REFUND_REVIEW_NOTE_MAX_LENGTH = 500;
export const REFUND_REVIEW_NOTE_REQUIRED_MESSAGE = "Say why you changed the split.";
/** At most this many refunds are reviewed in one request (one payout rarely has more than a few). */
export const REFUND_REVIEW_MAX_ADJUSTMENTS = 50;
export const REFUND_REVIEW_FIGURES_CHANGED_MESSAGE =
  "This payout changed while you were reviewing it: a refund was added or reviewed by someone else. Check the figures again.";

/**
 * A paid payout is marked as owed back only for an artist part above this; below it LAX absorbs
 * the amount. Finance can still recover a smaller one by hand.
 */
export const REFUND_RECOVER_ABOVE_PENCE = 2_500;

/** `share` is formatted money, for example "£60.00". */
export function refundReviewSplitMessage(share: string): string {
  return `The three parts must add up to ${share}.`;
}

/** `left` is formatted money: what is left of the sale price. */
export function refundReviewItemPartMessage(left: string): string {
  return `The item part can't be more than ${left}, what is left of the sale price.`;
}

/**
 * Confirms how much of each refund on a payout comes off the artist and how much LAX bears.
 * `payoutVersion` and each adjustment's `version` are what the reviewer was shown: anything newer
 * returns 409 `shop.figures_changed` and nothing is saved. Every refund waiting for review on the
 * payout must be listed, so a refund that arrived meanwhile is never confirmed unseen.
 */
export const RefundReviewBodySchema = Type.Object({
  payoutVersion: Type.Integer({ minimum: 1 }),
  adjustments: Type.Array(
    Type.Object({
      adjustmentId: Type.String({ format: "uuid" }),
      version: Type.Integer({ minimum: 1 }),
      /** Off the artist's payout. */
      artistPence: Type.Integer({ minimum: 0 }),
      /** Delivery refunded; LAX bears it. */
      deliveryPence: Type.Integer({ minimum: 0 }),
      /** Goodwill refunded; LAX bears it. */
      goodwillPence: Type.Integer({ minimum: 0 }),
    }),
    { minItems: 1, maxItems: REFUND_REVIEW_MAX_ADJUSTMENTS },
  ),
  /** Required when a figure differs from the one proposed. */
  note: Type.Optional(Type.String({ maxLength: REFUND_REVIEW_NOTE_MAX_LENGTH })),
});

export const RefundReviewResultSchema = Type.Object({
  payoutId: Type.String({ format: "uuid" }),
  status: Type.String(),
  refundedPence: Type.Integer({ minimum: 0 }),
  netPence: Type.Integer({ minimum: 0 }),
  /** The review cancelled the payout: the artist parts reached what the artist would be paid. */
  cancelled: Type.Boolean(),
  /** An amount is owed back by the artist, because the payout had already been paid. */
  owedBack: Type.Boolean(),
  /** Something still holds the payout (another refund, or an open dispute). */
  held: Type.Boolean(),
});

export type RefundReviewBody = Static<typeof RefundReviewBodySchema>;
export type RefundReviewResult = Static<typeof RefundReviewResultSchema>;

const SplitSchema = Type.Object({
  artistPence: Type.Integer({ minimum: 0 }),
  deliveryPence: Type.Integer({ minimum: 0 }),
  goodwillPence: Type.Integer({ minimum: 0 }),
});

/**
 * What the review dialog and the payout panel show for one payout: the figures and the version
 * the review will be checked against, and every refund on it that is not void. `status` of an
 * adjustment is `waiting_for_refund`, `refund_failed`, `to_review`, `reviewed` or `applied`; only
 * `to_review` ones are confirmed by a review.
 */
export const AdminPayoutRefundReviewSchema = Type.Object({
  payoutId: Type.String({ format: "uuid" }),
  /** Sent back as `payoutVersion`. */
  payoutVersion: Type.Integer({ minimum: 1 }),
  status: Type.String(),
  payeeName: Type.String(),
  orderId: Type.String({ format: "uuid" }),
  /** "LAX-S-10482". */
  orderReference: Type.String(),
  /** "Harbour Print · Edition 12"; null when the payout has no item. */
  itemLabel: Type.Union([Type.String(), Type.Null()]),
  grossPence: Type.Integer(),
  deductionsPence: Type.Integer(),
  refundedPence: Type.Integer(),
  netPence: Type.Integer(),
  payoutDueAt: Type.String(),
  paidAt: Type.Union([Type.String(), Type.Null()]),
  /** Delivery is recorded for the order; false while the payout waits for delivery. */
  possessionRecorded: Type.Boolean(),
  /** The order has a dispute that is open or closed for review. */
  disputeOpen: Type.Boolean(),
  /** What is left of the sale price for artist parts to take: sale price less fees and parts taken. */
  artistRoomPence: Type.Integer({ minimum: 0 }),
  holds: Type.Array(Type.String()),
  adjustments: Type.Array(
    Type.Object({
      adjustmentId: Type.String({ format: "uuid" }),
      /** Sent back as the adjustment's `version`. */
      version: Type.Integer({ minimum: 1 }),
      refundId: Type.String({ format: "uuid" }),
      status: Type.String(),
      /** This payout's share of the refund. */
      sharePence: Type.Integer({ minimum: 1 }),
      /** The whole refund, which can be more than this payout's share. */
      refundPence: Type.Integer({ minimum: 1 }),
      /** `item`, `delivery`, `goodwill`, `whole_order`, `frame` or `not_stated`. */
      purpose: Type.String(),
      /** The reason staff picked, as a word such as `damaged_in_transit`; null when none was kept. */
      reason: Type.Union([Type.String(), Type.Null()]),
      refundedAt: Type.String(),
      /** Null when the refund's purpose was never stated. */
      defaultSplit: Type.Union([SplitSchema, Type.Null()]),
      /** The split in force, once reviewed or applied. */
      split: Type.Union([SplitSchema, Type.Null()]),
      /** `refund_reversed` when the buyer's bank sent the refund back. */
      reopenedReason: Type.Union([Type.String(), Type.Null()]),
      reviewedByName: Type.Union([Type.String(), Type.Null()]),
      reviewedAt: Type.Union([Type.String(), Type.Null()]),
      note: Type.Union([Type.String(), Type.Null()]),
    }),
  ),
});

export type AdminPayoutRefundReview = Static<typeof AdminPayoutRefundReviewSchema>;
