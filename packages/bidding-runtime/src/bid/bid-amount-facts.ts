import {
  type BidAmountFacts,
  nextBidAmount,
  numberToMoneyString,
  parseMoneyToMinorUnits,
} from "@auction/domain";
import type { Lot } from "@auction/types";

/** The parts of a lot the amount rules read. */
export type BidAmountLot = Pick<
  Lot,
  "id" | "auctionType" | "currentPrice" | "startingPrice" | "minBidIncrement" | "marketingDetails"
>;

/** The most a placement commits the bidder to: the bid, or its maximum when higher (rule R1). */
export function committedBidAmount(input: {
  amount: number;
  maxAutoBidAmount?: number | null | undefined;
}): string {
  const max = input.maxAutoBidAmount;
  const committed =
    max != null && Number.isFinite(max) ? Math.max(input.amount, max) : input.amount;
  return numberToMoneyString(committed);
}

export type BidAmountFactsResult =
  | { ok: true; facts: BidAmountFacts }
  /** The estimate is in a currency the rules do not cover; the lot is refused, not guessed at. */
  | { ok: false; reason: "estimate_currency" };

/** Builds the facts `decideBidAmount` needs from the lot as it stands. */
export function bidAmountFactsFor(input: {
  lot: BidAmountLot;
  committed: string;
  ceiling: string;
}): BidAmountFactsResult {
  const { lot } = input;
  const estimate = lot.marketingDetails?.estimate;
  const hasEstimate = estimate != null && parseMoneyToMinorUnits(estimate.high || "0") > 0n;
  if (hasEstimate && estimate.currency.toUpperCase() !== "GBP") {
    return { ok: false, reason: "estimate_currency" };
  }
  return {
    ok: true,
    facts: {
      committed: input.committed,
      nextBid: nextBidAmount(lot),
      startingPrice: numberToMoneyString(Number.parseFloat(lot.startingPrice)),
      estimateHigh: hasEstimate ? estimate.high : null,
      ceiling: input.ceiling,
      increment: lot.minBidIncrement,
    },
  };
}
