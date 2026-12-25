import { minorUnitsToMoneyString, parseMoneyToMinorUnits } from "./money-compare.js";

/**
 * Rules for how large a bid amount may be. Pure: every amount is a money string in pounds, compared
 * in pence as whole numbers, never as floating point. GBP only.
 */

/** The most any bid, maximum or absentee bid can be unless a sale or lot raises it: £100,000,000. */
export const PLATFORM_DEFAULT_BID_CEILING_MINOR = 10_000_000_000n;

/** The most a ceiling can ever be set to, whoever sets it: £1,000,000,000. */
export const TECHNICAL_MAXIMUM_BID_CEILING_MINOR = 100_000_000_000n;

/** An amount strictly above this many times the reference needs a second, explicit yes. */
export const LARGE_BID_FACTOR = 10n;

/** An amount at or below £1,000 never needs a confirm: a slip costs little. */
export const LARGE_BID_FLOOR_MINOR = 100_000n;

export const PLATFORM_DEFAULT_BID_CEILING = minorUnitsToMoneyString(
  PLATFORM_DEFAULT_BID_CEILING_MINOR,
);
export const TECHNICAL_MAXIMUM_BID_CEILING = minorUnitsToMoneyString(
  TECHNICAL_MAXIMUM_BID_CEILING_MINOR,
);

/** What a large amount was measured against: the high estimate, or the next bid. */
export type BidReferenceKind = "estimate_high" | "next_bid";

export type BidAmountDecision =
  /** The amount can go ahead as it is. */
  | { kind: "ok" }
  /** Above the ceiling. No confirm can get past it. `maxAllowed` is null when no step fits. */
  | { kind: "above_ceiling"; ceiling: string; maxAllowed: string | null }
  /** Even the next bid is above the ceiling, so the lot takes no more bids online. */
  | { kind: "lot_at_ceiling"; ceiling: string }
  /** Far above the reference: the bidder must confirm this exact amount. */
  | { kind: "large"; reference: string; referenceKind: BidReferenceKind; factor: string };

export type BidAmountFacts = {
  /** What the action commits the bidder to: the larger of the bid and the maximum. */
  committed: string;
  /** The lowest amount the lot accepts now. */
  nextBid: string;
  startingPrice: string;
  /** The high estimate, or null when the lot has none. */
  estimateHigh: string | null;
  /** The lot's effective ceiling. */
  ceiling: string;
  /** The lot's flat increment, used to find the highest step under the ceiling. */
  increment?: string | undefined;
  /** The increment at a price, for a tiered ladder. Used instead of `increment` when given. */
  incrementAt?: IncrementAt | undefined;
};

/** Whether a money string holds a positive amount. */
function isPositive(amount: string | null | undefined): amount is string {
  return amount != null && parseMoneyToMinorUnits(amount) > 0n;
}

function maxOf(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}

function minOf(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

/**
 * The ceiling that applies to a lot: its own override, else its sale's, else the platform default.
 * An override can only raise the ceiling it replaces, so a lower one is ignored. Nothing can pass
 * the technical maximum. A missing, empty or zero override means "not set".
 */
export function effectiveCeiling(input: {
  lotOverride?: string | null | undefined;
  saleOverride?: string | null | undefined;
  platformDefault?: string | null | undefined;
}): string {
  let ceiling = minOf(
    isPositive(input.platformDefault)
      ? parseMoneyToMinorUnits(input.platformDefault)
      : PLATFORM_DEFAULT_BID_CEILING_MINOR,
    TECHNICAL_MAXIMUM_BID_CEILING_MINOR,
  );
  for (const override of [input.saleOverride, input.lotOverride]) {
    if (isPositive(override)) ceiling = maxOf(ceiling, parseMoneyToMinorUnits(override));
  }
  return minorUnitsToMoneyString(minOf(ceiling, TECHNICAL_MAXIMUM_BID_CEILING_MINOR));
}

/** Whether a hammer is strictly above a ceiling, compared in whole pence. Equal is allowed. */
export function hammerExceedsCeiling(hammer: string, ceiling: string): boolean {
  return parseMoneyToMinorUnits(hammer) > parseMoneyToMinorUnits(ceiling);
}

/**
 * The amount a large bid is measured against: the larger of the high estimate and the next bid,
 * where the next bid is never below the starting price. With no estimate it is the next bid.
 */
export function bidReference(input: {
  nextBid: string;
  startingPrice: string;
  estimateHigh: string | null;
}): { amount: string; kind: BidReferenceKind } {
  const next = maxOf(
    parseMoneyToMinorUnits(input.nextBid),
    parseMoneyToMinorUnits(input.startingPrice),
  );
  const estimate = isPositive(input.estimateHigh) ? parseMoneyToMinorUnits(input.estimateHigh) : 0n;
  return estimate >= next
    ? { amount: minorUnitsToMoneyString(estimate), kind: "estimate_high" }
    : { amount: minorUnitsToMoneyString(next), kind: "next_bid" };
}

/** Whether an amount is strictly over ten times the reference and over £1,000. */
export function isLargeBidAmount(committed: string, reference: string): boolean {
  const committedMinor = parseMoneyToMinorUnits(committed);
  return (
    committedMinor > LARGE_BID_FLOOR_MINOR &&
    committedMinor > parseMoneyToMinorUnits(reference) * LARGE_BID_FACTOR
  );
}

/**
 * The increment, in pence, that applies at a price: the gap from that price to the next valid step.
 * A flat increment is a function that always returns the same figure. For a tiered table it must
 * never fall as the price rises (a bigger price never has a smaller increment).
 */
export type IncrementAt = (priceMinor: bigint) => bigint;

/**
 * The highest amount a bidder can commit to under the ceiling: the largest step on the ladder at or
 * below it. The ladder starts at the next bid, and each step adds the increment that applies at the
 * step before it. `null` when the next bid itself is above the ceiling. Pure, in whole pence; runs
 * once per tier, not once per step.
 */
export function maxAllowedBidAmount(input: {
  nextBid: string;
  incrementAt: IncrementAt;
  ceiling: string;
}): string | null {
  const ceiling = parseMoneyToMinorUnits(input.ceiling);
  let price = parseMoneyToMinorUnits(input.nextBid);
  if (price > ceiling) return null;
  for (;;) {
    const step = input.incrementAt(price);
    if (step <= 0n) return minorUnitsToMoneyString(price);
    // Largest m with price + m*step at or below the ceiling and still inside this tier.
    let low = 0n;
    let high = (ceiling - price) / step;
    while (low < high) {
      const mid = (low + high + 1n) / 2n;
      if (input.incrementAt(price + mid * step) === step) low = mid;
      else high = mid - 1n;
    }
    const last = price + low * step;
    const after = last + step;
    if (after > ceiling) return minorUnitsToMoneyString(last);
    price = after;
  }
}

/**
 * Decides what to do with an amount a bid would commit to. The ceiling is checked first and has no
 * way past it; only then is the amount compared with the reference to see if it needs confirming.
 */
export function decideBidAmount(facts: BidAmountFacts): BidAmountDecision {
  const committed = parseMoneyToMinorUnits(facts.committed);
  const ceiling = parseMoneyToMinorUnits(facts.ceiling);
  const nextBid = maxOf(
    parseMoneyToMinorUnits(facts.nextBid),
    parseMoneyToMinorUnits(facts.startingPrice),
  );
  if (nextBid > ceiling) return { kind: "lot_at_ceiling", ceiling: facts.ceiling };
  if (committed > ceiling) {
    const flat = facts.increment ? parseMoneyToMinorUnits(facts.increment) : null;
    const ladder: IncrementAt | null = facts.incrementAt ?? (flat === null ? null : () => flat);
    return {
      kind: "above_ceiling",
      ceiling: facts.ceiling,
      maxAllowed: ladder
        ? maxAllowedBidAmount({
            nextBid: minorUnitsToMoneyString(nextBid),
            incrementAt: ladder,
            ceiling: facts.ceiling,
          })
        : null,
    };
  }
  const reference = bidReference(facts);
  if (!isLargeBidAmount(facts.committed, reference.amount)) return { kind: "ok" };
  return {
    kind: "large",
    reference: reference.amount,
    referenceKind: reference.kind,
    factor: LARGE_BID_FACTOR.toString(),
  };
}
