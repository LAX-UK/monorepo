import { describe, expect, it } from "vitest";
import type { IncrementAt } from "./bid-amount-rules.js";
import { nextBidAmount } from "./lot-page/next-bid.js";

/**
 * Every increment set the product knows about, as pence-per-price functions:
 * - flat increments: the platform fallback (£0.01), the saleroom default (£1.00) and the figures the
 *   development seed gives its lots (£50 and £100);
 * - tiered ladders: the shapes the bid-limit maths is tested against (a rising ladder with several
 *   bands, and a single step-up).
 * A tiered ladder must never fall as the price rises.
 */
const flat =
  (minor: bigint): IncrementAt =>
  () =>
    minor;
const banded =
  (
    bands: ReadonlyArray<readonly [upToMinor: bigint, stepMinor: bigint]>,
    top: bigint,
  ): IncrementAt =>
  (price) =>
    bands.find(([upTo]) => price < upTo)?.[1] ?? top;

const INCREMENT_SETS: ReadonlyArray<readonly [name: string, at: IncrementAt]> = [
  ["flat £0.01 (platform fallback)", flat(1n)],
  ["flat £1.00 (saleroom default)", flat(100n)],
  ["flat £50 (seed)", flat(5_000n)],
  ["flat £100 (seed)", flat(10_000n)],
  [
    "tiered 100/250/500",
    banded(
      [
        [100_000n, 10_000n],
        [500_000n, 25_000n],
      ],
      50_000n,
    ),
  ],
  ["tiered step-up at £10,000", (p) => (p < 10_000_000n ? 10_000n : 50_000n)],
];

/** Prices in pence from a penny up to £50m: dense at each power of ten and either side of it. */
function priceGrid(): bigint[] {
  const prices = new Set<bigint>();
  for (let exp = 0n; exp <= 9n; exp++) {
    const base = 10n ** exp;
    for (const mult of [1n, 2n, 25n, 5n, 75n, 99n]) {
      for (const delta of [-1n, 0n, 1n]) {
        const p = base * mult + delta;
        if (p > 0n) prices.add(p);
      }
    }
  }
  return [...prices].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

const money = (minor: bigint): string =>
  `${minor / 100n}.${(minor % 100n).toString().padStart(2, "0")}`;

describe.each(INCREMENT_SETS)("increment set: %s", (_name, incrementAt) => {
  const prices = priceGrid();

  it("never gives a smaller increment at a higher price", () => {
    for (let i = 1; i < prices.length; i++) {
      const low = prices[i - 1] as bigint;
      const high = prices[i] as bigint;
      expect(incrementAt(high), `at ${money(high)} after ${money(low)}`).toBeGreaterThanOrEqual(
        incrementAt(low),
      );
    }
  });

  it("always has a positive increment", () => {
    for (const price of prices) expect(incrementAt(price)).toBeGreaterThan(0n);
  });

  it("makes the next valid bid strictly greater than the current price", () => {
    for (const price of prices) {
      const step = incrementAt(price);
      expect(price + step).toBeGreaterThan(price);
      // The same rule the lot page applies: current price plus the lot's increment.
      const next = nextBidAmount({
        auctionType: "english",
        currentPrice: money(price),
        startingPrice: money(price),
        minBidIncrement: money(step),
      });
      expect(Number.parseFloat(next), `at ${money(price)}`).toBeGreaterThan(
        Number.parseFloat(money(price)),
      );
    }
  });
});

describe("the check itself", () => {
  it("would catch a table whose increment falls as the price rises", () => {
    const falling: IncrementAt = (p) => (p < 100_000n ? 10_000n : 5_000n);
    const prices = priceGrid();
    const decreases = prices.some((p, i) => i > 0 && falling(p) < falling(prices[i - 1] as bigint));
    expect(decreases).toBe(true);
  });
});
