import { describe, expect, it } from "vitest";
import { type IncrementAt, decideBidAmount, maxAllowedBidAmount } from "./bid-amount-rules.js";
import { nextBidAmount } from "./lot-page/next-bid.js";

/**
 * Increment ladders run through the real bid-limit maths (`maxAllowedBidAmount`, `decideBidAmount`).
 * Their binary search assumes a ladder never falls as the price rises, so each ladder is checked for
 * that, and the results are checked at and around every band edge.
 *
 * Where the figures come from:
 * - None of the flat figures below is an exported constant the domain package can import: the
 *   platform fallback is an inline `?? 0.01` in packages/validators/src/auto-bid.ts (validators
 *   depends on domain, so importing it would be circular); the saleroom default is the `"1.00"`
 *   column default in packages/db/src/schema/lots.ts (a drizzle schema, too heavy to pull into a
 *   pure domain test); the seed figures are inline literals in packages/db/src/seed/dev. They are
 *   therefore COPIES, marked below. If one changes at its source, update it here.
 * - The tiered ladders are illustrative shapes (the product has no tiered table of its own in
 *   source yet) that exercise the band-edge behaviour of the search.
 */

type Ladder = {
  name: string;
  at: IncrementAt;
  /** Prices in pence where the increment changes (empty for a flat ladder). */
  edges: readonly bigint[];
};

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

const TIERED_BANDS = [
  [100_000n, 10_000n],
  [500_000n, 25_000n],
] as const;

const LADDERS: readonly Ladder[] = [
  // COPY of packages/validators/src/auto-bid.ts fallback (0.01 pounds).
  { name: "flat £0.01 (platform fallback, copy)", at: flat(1n), edges: [] },
  // COPY of the lots.min_bid_increment column default in packages/db/src/schema/lots.ts.
  { name: "flat £1.00 (saleroom default, copy)", at: flat(100n), edges: [] },
  // COPIES of minBidIncrement figures in packages/db/src/seed/dev.
  { name: "flat £50 (seed, copy)", at: flat(5_000n), edges: [] },
  { name: "flat £100 (seed, copy)", at: flat(10_000n), edges: [] },
  // Illustrative tiered shapes.
  {
    name: "tiered 100/250/500",
    at: banded(TIERED_BANDS, 50_000n),
    edges: [100_000n, 500_000n],
  },
  {
    name: "tiered step-up at £100,000",
    at: (p) => (p < 10_000_000n ? 10_000n : 50_000n),
    edges: [10_000_000n],
  },
];

const money = (minor: bigint): string =>
  `${minor / 100n}.${(minor % 100n).toString().padStart(2, "0")}`;

const byValue = (a: bigint, b: bigint): number => (a < b ? -1 : a > b ? 1 : 0);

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
  return [...prices].sort(byValue);
}

/**
 * The one check every ladder must pass: the increment is positive at every price and never falls as
 * the price rises. Throws, naming the price, when it does not.
 */
function assertLadderIsMonotonicAndPositive(at: IncrementAt, prices: readonly bigint[]): void {
  let previous: bigint | undefined;
  for (const price of prices) {
    const step = at(price);
    if (step <= 0n) throw new Error(`increment ${step} is not positive at ${money(price)}`);
    if (previous !== undefined && step < previous) {
      throw new Error(`increment falls from ${previous} to ${step} at ${money(price)}`);
    }
    previous = step;
  }
}

/** Reference answer by walking the ladder one step at a time. Only used over short distances. */
function walkMaxAllowed(at: IncrementAt, nextBid: bigint, ceiling: bigint): bigint | null {
  if (nextBid > ceiling) return null;
  let price = nextBid;
  while (price + at(price) <= ceiling) price += at(price);
  return price;
}

/** Starting prices and ceilings clustered around each band edge (or a few steps in, if flat). */
function scenarioPoints(ladder: Ladder): { starts: bigint[]; ceilings: bigint[] } {
  const anchors = ladder.edges.length > 0 ? ladder.edges : [1_000n];
  const starts = new Set<bigint>();
  const ceilings = new Set<bigint>();
  for (const edge of anchors) {
    const before = ladder.at(edge - 1n);
    const after = ladder.at(edge);
    for (const s of [edge - 3n * before, edge - before, edge - 1n, edge]) {
      if (s > 0n) starts.add(s);
    }
    for (const c of [
      edge - 1n,
      edge,
      edge + 1n,
      edge + before,
      edge + after - 1n,
      edge + after,
      edge + 2n * after,
      edge + 2n * after + 1n,
    ]) {
      ceilings.add(c);
    }
  }
  return { starts: [...starts].sort(byValue), ceilings: [...ceilings].sort(byValue) };
}

describe.each(LADDERS)("increment ladder: $name", (ladder) => {
  const prices = priceGrid();

  it("is positive and never falls as the price rises", () => {
    assertLadderIsMonotonicAndPositive(ladder.at, prices);
  });

  it("makes the next valid bid strictly greater than the current price", () => {
    for (const price of prices) {
      const next = nextBidAmount({
        auctionType: "english",
        currentPrice: money(price),
        startingPrice: money(price),
        minBidIncrement: money(ladder.at(price)),
      });
      expect(Number.parseFloat(next), `at ${money(price)}`).toBeGreaterThan(
        Number.parseFloat(money(price)),
      );
    }
  });

  it("maxAllowedBidAmount agrees with a step-by-step walk at and around the band edges", () => {
    const { starts, ceilings } = scenarioPoints(ladder);
    for (const start of starts) {
      for (const ceiling of ceilings) {
        const got = maxAllowedBidAmount({
          nextBid: money(start),
          incrementAt: ladder.at,
          ceiling: money(ceiling),
        });
        const want = walkMaxAllowed(ladder.at, start, ceiling);
        expect(got, `start ${money(start)}, ceiling ${money(ceiling)}`).toBe(
          want === null ? null : money(want),
        );
      }
    }
  });

  it("maxAllowedBidAmount never falls as the ceiling rises, across bands", () => {
    const { starts, ceilings } = scenarioPoints(ladder);
    for (const start of starts) {
      let previous: bigint | null = null;
      for (const ceiling of ceilings) {
        const got = maxAllowedBidAmount({
          nextBid: money(start),
          incrementAt: ladder.at,
          ceiling: money(ceiling),
        });
        if (got === null) {
          expect(previous, `start ${money(start)}, ceiling ${money(ceiling)}`).toBeNull();
          continue;
        }
        const minor = BigInt(got.replace(".", ""));
        expect(minor).toBeLessThanOrEqual(ceiling);
        expect(minor).toBeGreaterThanOrEqual(start);
        if (previous !== null) {
          expect(minor, `start ${money(start)}, ceiling ${money(ceiling)}`).toBeGreaterThanOrEqual(
            previous,
          );
        }
        previous = minor;
      }
    }
  });

  it("decideBidAmount refuses just above the ceiling with the same maximum, and allows up to it", () => {
    const { starts, ceilings } = scenarioPoints(ladder);
    for (const start of starts) {
      for (const ceiling of ceilings) {
        const facts = {
          nextBid: money(start),
          startingPrice: money(start),
          estimateHigh: null,
          ceiling: money(ceiling),
          incrementAt: ladder.at,
        };
        const where = `start ${money(start)}, ceiling ${money(ceiling)}`;
        if (start > ceiling) {
          expect(decideBidAmount({ ...facts, committed: money(start) }).kind, where).toBe(
            "lot_at_ceiling",
          );
          continue;
        }
        const over = decideBidAmount({ ...facts, committed: money(ceiling + 1n) });
        expect(over, where).toEqual({
          kind: "above_ceiling",
          ceiling: money(ceiling),
          maxAllowed: maxAllowedBidAmount({
            nextBid: money(start),
            incrementAt: ladder.at,
            ceiling: money(ceiling),
          }),
        });
        expect(decideBidAmount({ ...facts, committed: money(ceiling) }).kind, where).not.toBe(
          "above_ceiling",
        );
      }
    }
  });
});

describe("the check itself", () => {
  it("throws for a ladder whose increment falls as the price rises", () => {
    const falling: IncrementAt = (p) => (p < 100_000n ? 10_000n : 5_000n);
    expect(() => assertLadderIsMonotonicAndPositive(falling, priceGrid())).toThrow(/falls/);
  });

  it("throws for a ladder with a zero increment", () => {
    expect(() => assertLadderIsMonotonicAndPositive(() => 0n, priceGrid())).toThrow(/not positive/);
  });
});
