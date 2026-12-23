import type { BidWithLot, ScheduledMaximumWithLot } from "@/lib/data/dto/dashboard-dtos";

/**
 * Marks a row on My bids that stands for a maximum left before the lot opened. It is not a bid
 * yet: the saleroom bids it for the bidder from the opening, up to this amount.
 */
export const SCHEDULED_MAXIMUM_PLACED_VIA = "scheduled-maximum";

export function isScheduledMaximumBid(bid: Pick<BidWithLot["bid"], "placedVia">): boolean {
  return bid.placedVia === SCHEDULED_MAXIMUM_PLACED_VIA;
}

/**
 * A waiting maximum as a row of My bids, so it is grouped, sorted, filtered and shown beside the
 * bids that have been placed. Its amount is the maximum itself, never a price anyone has bid.
 */
export function scheduledMaximumAsBidRow(row: ScheduledMaximumWithLot): BidWithLot {
  const { maximum } = row;
  return {
    bid: {
      id: maximum.id,
      lotId: maximum.lotId,
      placedByUserId: maximum.userId,
      buyerLegalEntityId: maximum.buyerLegalEntityId,
      amount: maximum.maxAmount,
      isWinning: false,
      isAutoBid: true,
      maxAutoBidAmount: maximum.maxAmount,
      placedVia: SCHEDULED_MAXIMUM_PLACED_VIA,
      createdAt: maximum.placedAt,
    },
    lot: row.lot,
    ...(row.placedBy === undefined ? {} : { placedBy: row.placedBy }),
  };
}
