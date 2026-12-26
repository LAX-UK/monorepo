import { REFUND_RECOVER_ABOVE_PENCE } from "@auction/shop-contracts";

/*
 * How a refund is shared between the artist's payout and LAX, before finance looks at it.
 * Goods come off the artist; delivery and goodwill stay with LAX. Pure rules: no database.
 */

/** What a refund is for, as recorded when it is made (`shop_refund.purpose`). */
export type RefundPurpose =
  | "item"
  | "frame"
  | "delivery"
  | "goodwill"
  | "whole_order"
  | "not_stated";

/** One refund's share of one payout, in pence, split by who bears it. The parts add up to the share. */
export type RefundSplit = {
  /** Comes off the artist's payout. */
  artistPence: number;
  /** Delivery refunded; LAX bears it. */
  deliveryPence: number;
  /** Goodwill refunded; LAX bears it. */
  goodwillPence: number;
};

/** A paid payout owes money back only for an artist part above this; below it LAX absorbs it. */
export const RECOVER_ARTIST_PART_ABOVE_PENCE = REFUND_RECOVER_ABOVE_PENCE;

export type DefaultSplitInput = {
  purpose: RefundPurpose;
  /** This payout's share of the refund. */
  sharePence: number;
  /** What the artist can still lose on this payout: the sale price less fees and refunds so far. */
  artistRoomPence: number;
  /** The delivery charge not yet refunded, shared by every payout this refund touches. */
  deliveryRoomPence: number;
  /** The refund covers everything left on the order (needed for a whole-order refund to have a default). */
  coversWholeOrder: boolean;
};

/**
 * The split proposed for a refund's share of a payout, or null when the rules cannot say (a
 * refund whose purpose was never stated, or a part-order refund): the reviewer must then choose.
 * A frame has no artist payout, so it has no split either.
 */
export function defaultRefundSplit(input: DefaultSplitInput): RefundSplit | null {
  const share = Math.max(0, input.sharePence);
  switch (input.purpose) {
    case "item": {
      const artistPence = Math.min(share, Math.max(0, input.artistRoomPence));
      return { artistPence, deliveryPence: 0, goodwillPence: share - artistPence };
    }
    case "delivery":
      return { artistPence: 0, deliveryPence: share, goodwillPence: 0 };
    case "goodwill":
      return { artistPence: 0, deliveryPence: 0, goodwillPence: share };
    case "whole_order": {
      if (!input.coversWholeOrder) return null;
      const artistPence = Math.min(share, Math.max(0, input.artistRoomPence));
      const laxPence = share - artistPence;
      const deliveryPence = Math.min(laxPence, Math.max(0, input.deliveryRoomPence));
      return { artistPence, deliveryPence, goodwillPence: laxPence - deliveryPence };
    }
    case "frame":
    case "not_stated":
      return null;
  }
}

/** The same split with nothing off the artist: what a refund the buyer's bank sent back proposes. */
export function withoutArtistPart(split: RefundSplit): RefundSplit {
  return {
    artistPence: 0,
    deliveryPence: split.deliveryPence,
    goodwillPence: split.goodwillPence + split.artistPence,
  };
}

/** Purposes whose default artist part counts towards a full refund as soon as the refund settles. */
export function purposeCountsAtSettlement(purpose: RefundPurpose): boolean {
  return purpose === "item" || purpose === "whole_order";
}

/** Whether a payout already paid is marked as owed back for this artist part (recover above £25). */
export function owesBackAfterPayout(artistPartPence: number): boolean {
  return artistPartPence > RECOVER_ARTIST_PART_ABOVE_PENCE;
}

/** Which adjustment status a refund's own status calls for. */
export type RefundAdjustmentStatus =
  | "waiting_for_refund"
  | "refund_failed"
  | "to_review"
  | "reviewed"
  | "applied"
  | "void";

export function adjustmentStatusForRefund(
  refundStatus: "pending" | "succeeded" | "failed" | "cancelled",
): "waiting_for_refund" | "refund_failed" | "to_review" | "void" {
  switch (refundStatus) {
    case "pending":
      return "waiting_for_refund";
    case "failed":
      return "refund_failed";
    case "succeeded":
      return "to_review";
    case "cancelled":
      return "void";
  }
}
