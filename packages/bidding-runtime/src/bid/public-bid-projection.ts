import { createHash } from "node:crypto";
import type { Bid } from "@auction/types";
import {
  type BidOwnerFields,
  type BidViewer,
  type LotRealtimeBidRecord,
  type PublicBid,
  bidOwnerUserId,
  toPublicBid,
} from "@auction/validators";

/** Stable opaque handle for correlating bids on one lot without exposing user ids. */
export function lotBidderRef(lotId: string, userId: string): string {
  return createHash("sha256").update(`${lotId}:${userId}`).digest("hex").slice(0, 16);
}

/** The per-lot reference of the bidder who placed `bid`. */
export function bidderRefForBid(bid: BidOwnerFields & { lotId: string }): string {
  return lotBidderRef(bid.lotId, bidOwnerUserId(bid) ?? "unknown");
}

/**
 * A bid as a non-staff viewer may read it: every buyer-facing response (bid and auto-bid answers,
 * their idempotent replays, lot and sale bid reads) goes through here. See {@link PublicBid}.
 */
export function publicBidForViewer(
  bid: Bid,
  viewer: BidViewer,
  paddleEnding: string | null = null,
): PublicBid {
  return toPublicBid(bid, bidderRefForBid(bid), viewer, paddleEnding);
}

/**
 * The bid as it goes onto a lot's Redis channel. Chosen field by field: no maximum, account, clerk
 * or booking ever reaches the channel, and the gateway decides per socket who sees the bidder.
 * The paddle goes as its last two digits only, never the number.
 */
export function realtimeBidRecord(
  bid: Bid,
  paddleEnding: string | null = null,
): LotRealtimeBidRecord {
  const owner = bidOwnerUserId(bid);
  return {
    id: bid.id,
    amount: bid.amount,
    ...(owner ? { placedByUserId: owner } : {}),
    bidderRef: bidderRefForBid(bid),
    ...(paddleEnding ? { paddleEnding } : {}),
    isAutoBid: bid.isAutoBid,
    ...(bid.autoBidStepAmount !== undefined ? { autoBidStepAmount: bid.autoBidStepAmount } : {}),
    ...(bid.placedVia !== undefined ? { placedVia: bid.placedVia } : {}),
  };
}
