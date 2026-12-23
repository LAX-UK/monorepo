export type Bid = {
  id: string;
  lotId: string;
  /** Transitional compatibility only; new API mappers do not emit this field. */
  bidderId?: string;
  /** Human user who placed the bid (audit trail). */
  placedByUserId?: string | undefined;
  /** Acting legal entity at time of bid. */
  buyerLegalEntityId?: string | undefined;
  amount: string;
  isWinning: boolean;
  isAutoBid: boolean;
  maxAutoBidAmount: string | null;
  /** Buyer-chosen proxy raise step for this bid row. */
  autoBidStepAmount?: string | null;
  /** Origin of bid: web, absentee, telephone, saleroom, … */
  placedVia?: string | null;
  telephoneBookingId?: string | null;
  clerkUserId?: string | null;
  /** The bidder's name or email; only a staff read of a lot's bids carries it. */
  bidderName?: string | null;
  createdAt: Date;
};

export type NewBid = {
  /** Transitional compatibility for old call sites; prefer placedByUserId. */
  bidderId?: string;
  placedByUserId?: string;
  buyerLegalEntityId?: string;
  amount: number;
};
