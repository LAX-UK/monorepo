import { bidReference, isLargeBidAmount } from "../bid-amount-rules.js";
import { minorUnitsToMoneyString, parseMoneyToMinorUnits } from "../money-compare.js";
import { type NextBidLot, lotIncrement, nextBidAmount } from "./next-bid.js";

/**
 * Reads an amount a person typed: pounds with optional thousands commas, a leading "£" and up to
 * two decimals. Anything else is not an amount.
 */
export function parseTypedAmount(text: string): string | null {
  const cleaned = text.trim().replace(/^£\s*/, "").replace(/,/g, "");
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(cleaned)) return null;
  const minor = parseMoneyToMinorUnits(cleaned);
  return minor > 0n ? minorUnitsToMoneyString(minor) : null;
}

export type TypedMaximum =
  /** Nothing typed yet. */
  | { kind: "empty" }
  /** Not an amount in pounds. */
  | { kind: "invalid" }
  /** Below what the lot accepts next. */
  | { kind: "below_next"; nextBid: string }
  /** A valid amount; `snapped` is the nearest valid step at or below what was typed. */
  | { kind: "ok"; typed: string; snapped: string; exact: boolean };

/**
 * Brings a typed maximum onto the lot's own steps: the next bid plus a whole number of increments.
 * It rounds down, never up, so the bidder is never committed to more than they typed.
 */
export function snapTypedMaximum(lot: NextBidLot, text: string): TypedMaximum {
  if (text.trim() === "") return { kind: "empty" };
  const typed = parseTypedAmount(text);
  if (typed === null) return { kind: "invalid" };
  const next = nextBidAmount(lot);
  const typedMinor = parseMoneyToMinorUnits(typed);
  const nextMinor = parseMoneyToMinorUnits(next);
  if (typedMinor < nextMinor) return { kind: "below_next", nextBid: next };
  const stepMinor = parseMoneyToMinorUnits(lotIncrement(lot));
  const steps = (typedMinor - nextMinor) / stepMinor;
  const snappedMinor = nextMinor + steps * stepMinor;
  return {
    kind: "ok",
    typed,
    snapped: minorUnitsToMoneyString(snappedMinor),
    exact: snappedMinor === typedMinor,
  };
}

/**
 * Whether a maximum is large enough to ask again. The same rule the server applies: strictly over
 * ten times the reference (the larger of the high estimate and the next bid, never below the
 * starting price) and over £1,000.
 */
export function isLargeMaximum(input: {
  amount: string;
  estimateHigh: string | null;
  nextBid: string;
  startingPrice: string;
}): boolean {
  return isLargeBidAmount(input.amount, bidReference(input).amount);
}
