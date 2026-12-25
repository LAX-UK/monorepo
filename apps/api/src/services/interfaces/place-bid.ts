import type { BidAmountChannel, PlaceBidWithIdempotencyOutcome } from "@auction/bidding-runtime";
import type { Bid } from "@auction/types";
import type { Result } from "neverthrow";
import type { BidError } from "../../lib/errors.js";

export type PlaceBidPlacement = {
  placedVia?: string;
  telephoneBookingId?: string;
  clerkUserId?: string;
  /** Saleroom paddle bid: sale + paddle for eligibility cap lookup. */
  saleId?: string;
  paddleNumber?: number;
};

/** Single canonical input for bid placement (no legacy positional overload). */
export type PlaceBidInput = {
  placedByUserId: string;
  buyerLegalEntityId: string;
  lotId: string;
  amount: number;
  maxAutoBidAmount?: number;
  autoBidStepAmount?: number;
  /** The next bid the bidder was shown when they confirmed; tells "outbid while confirming" apart. */
  seenNextBid?: string;
  placement?: PlaceBidPlacement;
  /** Durable idempotency for internal replays (e.g. absentee). */
  internalPlacementKey?: string;
  /**
   * When the bidder's maximum was set, if earlier than this placement (an absentee bid is dated
   * from its booking). An earlier maximum wins a tie. Defaults to now.
   */
  maxAutoBidSetAt?: Date;
  /**
   * The standing leader raising their own maximum so the price lifts to the reserve. It runs the
   * whole bid pipeline (events, anti-snipe, early close, notifications, broadcast) but skips the
   * "already leading" and minimum-increment checks, and keeps the tie time of an unchanged maximum.
   */
  raiseOwnMaximum?: boolean;
  /** A first maximum on an open lot; the pipeline works out the opening bid under the lot lock. */
  openingMaximum?: boolean;
  /** The confirmation token sent back after a large amount was flagged. */
  largeBidConfirmation?: string;
  /** The channel the amount rules apply to, when `placement` does not say (the auto-bid route). */
  amountChannel?: BidAmountChannel;
  /** An absentee maximum bid when its lot opens: confirmed at booking, capped at the ceiling. */
  absenteeReplay?: boolean;
};

/** Narrow port for callers that only need to place bids (e.g. absentee replay). */
export interface IBidPlacer {
  placeBid(input: PlaceBidInput): Promise<Result<Bid, BidError>>;
}

export type PlaceBidWithIdempotencyInput = {
  placedByUserId: string;
  buyerLegalEntityId?: string;
  idempotencyKey?: string;
  lotId: string;
  amount: number;
  maxAutoBidAmount?: number;
  autoBidStepAmount?: number;
  /** The next bid the bidder was shown when they confirmed; tells "outbid while confirming" apart. */
  seenNextBid?: string;
  placedVia?: string;
  telephoneBookingId?: string;
  clerkUserId?: string;
  saleId?: string;
  paddleNumber?: number;
  /** The confirmation token sent back after a large amount was flagged. */
  largeBidConfirmation?: string;
  amountChannel?: BidAmountChannel;
};

/** Narrow port for HTTP/auto-bid callers that need idempotent placement. */
export interface IBidPlacerWithIdempotency extends IBidPlacer {
  placeBidWithIdempotency(
    input: PlaceBidWithIdempotencyInput,
  ): Promise<PlaceBidWithIdempotencyOutcome>;
}
