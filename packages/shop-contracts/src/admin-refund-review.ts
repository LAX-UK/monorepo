import "./contract-formats.js";
import { type Static, Type } from "@sinclair/typebox";

/** The reason finance gives when the split they confirm differs from the one proposed. */
export const REFUND_REVIEW_NOTE_MAX_LENGTH = 500;
export const REFUND_REVIEW_NOTE_REQUIRED_MESSAGE = "Say why you changed the split.";
/** At most this many refunds are reviewed in one request (one payout rarely has more than a few). */
export const REFUND_REVIEW_MAX_ADJUSTMENTS = 50;
export const REFUND_REVIEW_FIGURES_CHANGED_MESSAGE =
  "This payout changed while you were reviewing it: a refund was added or reviewed by someone else. Check the figures again.";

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
