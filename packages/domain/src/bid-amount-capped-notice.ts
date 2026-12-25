/**
 * What a bidder is told when a maximum they left was above the bid ceiling and was lowered to it
 * (docs/design/bid-limits.md, "Auto-bid maximums and absentee bids" and "Bidder: refusals").
 * The words live here once; the worker writes the notice and the web app only shows it.
 */

/** The notification kind, as stored on the `notification` row. */
export const BID_AMOUNT_CAPPED_NOTIFICATION_TYPE = "bid_amount_capped";

/** Formats a GBP major-unit string for a notice; injected so the domain stays free of locale code. */
export type CappedMoneyWords = (amount: string) => string;

export type BidAmountCappedNotice = { title: string; message: string };

/**
 * The notice for one capped maximum. `lotNumber` is the lot's number in its sale, which is how the
 * bidder knows the lot; a lot without one is called "this lot".
 */
export function bidAmountCappedNotice(input: {
  lotNumber: number | null;
  ceiling: string;
  money: CappedMoneyWords;
}): BidAmountCappedNotice {
  const limit = input.money(input.ceiling);
  const lot = input.lotNumber === null ? "this lot" : `lot ${input.lotNumber}`;
  return {
    title: `Your maximum on ${lot} was lowered`,
    message: `Your maximum was above ${limit}, the most lax bid accepts on this lot, so we bid up to ${limit} for you.`,
  };
}

/**
 * The once-only key for one capped maximum: the bidder, the lot, the maximum they left and the
 * ceiling it was lowered to. The same maximum capped again (a replay, or another proxy step)
 * has the same key and writes no second notice; a new, different maximum is a new notice.
 */
export function bidAmountCappedDedupeKey(input: {
  bidderUserId: string;
  lotId: string;
  amount: string;
  ceiling: string;
}): string {
  const norm = (value: string) => {
    const n = Number.parseFloat(value);
    return Number.isFinite(n) ? n.toFixed(2) : value.trim();
  };
  return `bid-amount-capped:${input.lotId}:${input.bidderUserId}:${norm(input.amount)}:${norm(input.ceiling)}`;
}
