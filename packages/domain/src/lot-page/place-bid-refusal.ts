import { moneyLt } from "../money-compare.js";
import { type NextBidLot, nextBidAmount } from "./next-bid.js";

/** The refusals a bid dialog can phrase, each with a small payload of facts. */
export const PLACE_BID_ERROR_CODES = {
  outbid_during_confirm: "outbid_during_confirm",
  over_limit: "over_limit",
  registration_required: "registration_required",
  registration_pending: "registration_pending",
  lot_closed: "lot_closed",
  /** An in-room sale has started: a maximum can no longer be left for it online. */
  absentee_closed_sale_started: "absentee_closed_sale_started",
  amount_invalid: "amount_invalid",
  /** A maximum on an open lot that cannot reach the next bid; carries nextBidAmount. */
  maximum_below_next_bid: "maximum_below_next_bid",
  /** A maximum cannot be left on this kind of lot (sealed, Dutch). */
  maximum_not_available: "maximum_not_available",
  /** The bidder asked to delete their account; new bids wait until they cancel. */
  account_deletion_pending: "account_deletion_pending",
  /** The amount is far above what the lot is expected to make: confirm it, or change it. */
  large_bid_confirm: "large_bid_confirm",
  /** The amount, or the lot's next bid, is above the lot's bid ceiling. */
  above_ceiling: "above_ceiling",
} as const;

/**
 * The codes the server raises for the amount rules, with the HTTP status each is sent with. The
 * ceiling settings codes are raised only by the ceiling settings routes.
 */
export const BID_AMOUNT_REFUSAL_STATUS = {
  large_bid_confirmation_required: 409,
  large_bid_confirmation_invalid: 409,
  bid_above_ceiling: 400,
  lot_at_ceiling: 400,
  ceiling_below_current: 400,
  ceiling_above_maximum: 400,
  ceiling_below_lot_prices: 400,
} as const;

export type BidAmountRefusalCode = keyof typeof BID_AMOUNT_REFUSAL_STATUS;

export type PlaceBidErrorCode = (typeof PLACE_BID_ERROR_CODES)[keyof typeof PLACE_BID_ERROR_CODES];

export type PlaceBidErrorDetails = Readonly<Record<string, string>>;

export type TypedPlaceBidRefusal = {
  code: PlaceBidErrorCode;
  details: PlaceBidErrorDetails;
};

/** Codes the bidding channels raise internally, and the typed code a bid dialog receives. */
const TYPED_CODE_BY_RAISED_CODE: Readonly<Record<string, PlaceBidErrorCode>> = {
  sale_registration_required: "registration_required",
  sale_registration_pending: "registration_pending",
  bid_limit_exceeded: "over_limit",
  authorisation_total_limit_exceeded: "over_limit",
  organisation_limit_exceeded: "over_limit",
  large_bid_confirmation_required: "large_bid_confirm",
  large_bid_confirmation_invalid: "large_bid_confirm",
  bid_above_ceiling: "above_ceiling",
  lot_at_ceiling: "above_ceiling",
};

/**
 * Presents a raised refusal in its typed form. A code that is already typed, or not one of the
 * dialog's concern, comes back as `null` and is sent as it was raised.
 */
export function typedPlaceBidRefusal(
  code: string | undefined,
  details: PlaceBidErrorDetails | undefined,
): TypedPlaceBidRefusal | null {
  if (!code) return null;
  const typed = TYPED_CODE_BY_RAISED_CODE[code];
  if (!typed) return null;
  // Both ceiling codes arrive as one typed code; the dialog still needs to tell them apart.
  if (code === "lot_at_ceiling")
    return { code: typed, details: { ...(details ?? {}), reason: "lot_at_ceiling" } };
  if (typed !== "over_limit") return { code: typed, details: details ?? {} };
  // The room left under the binding limit: the most the bidder can still commit to.
  const remaining = details?.available ?? details?.remaining;
  return { code: typed, details: { ...(details ?? {}), ...(remaining ? { remaining } : {}) } };
}

/**
 * Why an amount below the minimum was refused. A bidder who confirmed against an older next bid
 * was outbid while confirming; anyone else sent an amount the lot does not accept. Both are told
 * the amount to use.
 */
export function amountRefusal(input: {
  lot: NextBidLot;
  /** The next bid the bidder was shown when they confirmed. */
  seenNextBid?: string | null | undefined;
}): TypedPlaceBidRefusal {
  const next = nextBidAmount(input.lot);
  if (input.seenNextBid && moneyLt(input.seenNextBid, next)) {
    return { code: "outbid_during_confirm", details: { nextBidAmount: next } };
  }
  return { code: "amount_invalid", details: { nearestValidAmount: next } };
}

const CLOSED_STATUSES: ReadonlySet<string> = new Set(["ended", "cancelled", "voided"]);

/** Whether a lot status means bidding is over (a scheduled lot is not closed, only not open yet). */
export function isBiddingClosedStatus(status: string): boolean {
  return CLOSED_STATUSES.has(status);
}
