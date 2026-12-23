import type { Bid } from "@auction/types";

/**
 * The one shape a bid leaves the server in for anyone who is not staff: what was bid, when and
 * through which channel, a per-lot bidder reference that tells one bidder from another without
 * naming them, and whether the bid is the viewer's own. Only the bidder themselves also gets their
 * user id and their own maximum and step. Fields are listed, never spread, so a column added to the
 * bid row later stays private until someone chooses to show it.
 *
 * Staff who hold the capability to manage an auction read the full row instead; that choice is
 * made by the caller, never here.
 */
export type PublicBid = {
  id: string;
  lotId: string;
  amount: string;
  isWinning: boolean;
  isAutoBid: boolean;
  placedVia: string | null;
  createdAt: Date;
  /** Per-lot opaque reference: the same bidder has the same reference on one lot, and no other. */
  bidderRef: string;
  isViewerOwn: boolean;
  /**
   * Last two digits of the bidder's sale paddle ("47"); `null` when they hold none. The full paddle
   * never leaves the server for anyone but staff.
   */
  paddleEnding: string | null;
  /** The viewer's own user id on their own bid; `null` on anyone else's. */
  placedByUserId: string | null;
  /** The viewer's own maximum on their own bid; `null` on anyone else's. */
  maxAutoBidAmount: string | null;
  /** The viewer's own proxy step on their own bid; `null` on anyone else's. */
  autoBidStepAmount: string | null;
};

/** The fields that say whose a bid is. */
export type BidOwnerFields = {
  placedByUserId?: string | null | undefined;
  bidderId?: string | null | undefined;
};

/** Who is reading a bid. No user id is an anonymous viewer. */
export type BidViewer = { userId?: string | null | undefined };

/** The user a bid belongs to, if the row says. */
export function bidOwnerUserId(bid: BidOwnerFields): string | undefined {
  const owner = bid.placedByUserId || bid.bidderId;
  return owner ? owner : undefined;
}

/** Whether a bid is the viewer's own. An anonymous viewer owns nothing. */
export function isViewersBid(bid: BidOwnerFields, viewer: BidViewer): boolean {
  const owner = bidOwnerUserId(bid);
  return Boolean(viewer.userId && owner && owner === viewer.userId);
}

/**
 * A bid as `viewer` may read it. `bidderRef` is computed by the caller (it needs a hash, which this
 * package leaves to the server so it stays usable in the browser); so is `paddleEnding`, which
 * needs a registration lookup.
 */
export function toPublicBid(
  bid: Bid,
  bidderRef: string,
  viewer: BidViewer,
  paddleEnding: string | null = null,
): PublicBid {
  const own = isViewersBid(bid, viewer);
  return {
    id: bid.id,
    lotId: bid.lotId,
    amount: bid.amount,
    isWinning: bid.isWinning,
    isAutoBid: bid.isAutoBid,
    placedVia: bid.placedVia ?? null,
    createdAt: bid.createdAt,
    bidderRef,
    isViewerOwn: own,
    paddleEnding,
    placedByUserId: own ? (bidOwnerUserId(bid) ?? null) : null,
    maxAutoBidAmount: own ? bid.maxAutoBidAmount : null,
    autoBidStepAmount: own ? (bid.autoBidStepAmount ?? null) : null,
  };
}
