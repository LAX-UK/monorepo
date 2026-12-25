import { describe, expect, it } from "vitest";
import {
  type IncrementAt,
  LARGE_BID_FACTOR,
  LARGE_BID_FLOOR_MINOR,
  PLATFORM_DEFAULT_BID_CEILING,
  TECHNICAL_MAXIMUM_BID_CEILING,
  bidReference,
  decideBidAmount,
  effectiveCeiling,
  hammerExceedsCeiling,
  isLargeBidAmount,
  maxAllowedBidAmount,
} from "./bid-amount-rules.js";

describe("constants", () => {
  it("holds the agreed limits", () => {
    expect(PLATFORM_DEFAULT_BID_CEILING).toBe("100000000.00");
    expect(TECHNICAL_MAXIMUM_BID_CEILING).toBe("1000000000.00");
    expect(LARGE_BID_FACTOR).toBe(10n);
    expect(LARGE_BID_FLOOR_MINOR).toBe(100_000n);
  });
});

describe("effectiveCeiling", () => {
  it("is the platform default with no overrides", () => {
    expect(effectiveCeiling({})).toBe("100000000.00");
    expect(effectiveCeiling({ lotOverride: null, saleOverride: "", platformDefault: null })).toBe(
      "100000000.00",
    );
  });

  it("prefers the lot, then the sale, then the platform", () => {
    expect(effectiveCeiling({ saleOverride: "200000000" })).toBe("200000000.00");
    expect(effectiveCeiling({ saleOverride: "200000000", lotOverride: "300000000" })).toBe(
      "300000000.00",
    );
  });

  it("ignores an override that tries to lower what it replaces", () => {
    expect(effectiveCeiling({ saleOverride: "50000000" })).toBe("100000000.00");
    expect(effectiveCeiling({ saleOverride: "200000000", lotOverride: "150000000" })).toBe(
      "200000000.00",
    );
    expect(effectiveCeiling({ lotOverride: "99999999.99" })).toBe("100000000.00");
  });

  it("follows a platform default that has been lowered, and still allows raises", () => {
    expect(effectiveCeiling({ platformDefault: "10000000" })).toBe("10000000.00");
    expect(effectiveCeiling({ platformDefault: "10000000", lotOverride: "20000000" })).toBe(
      "20000000.00",
    );
  });

  it("never passes the technical maximum", () => {
    expect(effectiveCeiling({ lotOverride: "1000000000" })).toBe("1000000000.00");
    expect(effectiveCeiling({ lotOverride: "1000000000.01" })).toBe("1000000000.00");
    expect(effectiveCeiling({ saleOverride: "5000000000" })).toBe("1000000000.00");
    expect(effectiveCeiling({ platformDefault: "5000000000" })).toBe("1000000000.00");
  });
});

describe("bidReference", () => {
  it("is the higher of the high estimate and the next bid", () => {
    expect(bidReference({ nextBid: "2600", startingPrice: "2500", estimateHigh: "5000" })).toEqual({
      amount: "5000.00",
      kind: "estimate_high",
    });
    expect(bidReference({ nextBid: "7250", startingPrice: "2500", estimateHigh: "5000" })).toEqual({
      amount: "7250.00",
      kind: "next_bid",
    });
  });

  it("is the next bid with no estimate", () => {
    for (const estimateHigh of [null, "0"]) {
      expect(bidReference({ nextBid: "2600", startingPrice: "2500", estimateHigh })).toEqual({
        amount: "2600.00",
        kind: "next_bid",
      });
    }
  });

  it("is never below the starting price", () => {
    expect(bidReference({ nextBid: "100", startingPrice: "2500", estimateHigh: null })).toEqual({
      amount: "2500.00",
      kind: "next_bid",
    });
    expect(bidReference({ nextBid: "100", startingPrice: "2500", estimateHigh: "1000" })).toEqual({
      amount: "2500.00",
      kind: "next_bid",
    });
  });
});

describe("isLargeBidAmount", () => {
  it("is not large at exactly ten times the reference, and is a penny over", () => {
    expect(isLargeBidAmount("50000.00", "5000.00")).toBe(false);
    expect(isLargeBidAmount("50000.01", "5000.00")).toBe(true);
  });

  it("is never large at or below £1,000", () => {
    expect(isLargeBidAmount("1000.00", "10.00")).toBe(false);
    expect(isLargeBidAmount("150.00", "10.00")).toBe(false);
    expect(isLargeBidAmount("1000.01", "10.00")).toBe(true);
  });
});

describe("maxAllowedBidAmount", () => {
  const flat250: IncrementAt = () => 25_000n;
  // £100 steps below £1,000, £250 steps from £1,000 up to £5,000, £500 steps from £5,000.
  const tiered: IncrementAt = (p) => (p < 100_000n ? 10_000n : p < 500_000n ? 25_000n : 50_000n);

  it("flat table: the highest step at or below the ceiling", () => {
    expect(maxAllowedBidAmount({ nextBid: "1000", incrementAt: flat250, ceiling: "2100" })).toBe(
      "2000.00",
    );
  });

  it("flat table: a penny ladder under a huge ceiling is found without stepping", () => {
    expect(
      maxAllowedBidAmount({ nextBid: "10", incrementAt: () => 1n, ceiling: "100000000" }),
    ).toBe("100000000.00");
  });

  it("tiered table: a ceiling mid-tier lands on a step of that tier", () => {
    // 800, 900, 1000, 1250, ... 4750, 5000, 5500 ...; ceiling 3100 sits between 3000 and 3250.
    expect(maxAllowedBidAmount({ nextBid: "800", incrementAt: tiered, ceiling: "3100" })).toBe(
      "3000.00",
    );
    // Ceiling 5700 sits between 5500 and 6000.
    expect(maxAllowedBidAmount({ nextBid: "800", incrementAt: tiered, ceiling: "5700" })).toBe(
      "5500.00",
    );
  });

  it("tiered table: a single flat guess would give a figure that is not a step", () => {
    // 800 + k*100 would say 5700; the real ladder has no 5700.
    expect(maxAllowedBidAmount({ nextBid: "800", incrementAt: tiered, ceiling: "5700" })).not.toBe(
      "5700.00",
    );
  });

  it("a ceiling exactly on a step is that step", () => {
    expect(maxAllowedBidAmount({ nextBid: "800", incrementAt: tiered, ceiling: "1250" })).toBe(
      "1250.00",
    );
    expect(maxAllowedBidAmount({ nextBid: "1000", incrementAt: flat250, ceiling: "2250" })).toBe(
      "2250.00",
    );
  });

  it("is the next bid when only it fits, and null when the lot is at its ceiling", () => {
    expect(maxAllowedBidAmount({ nextBid: "1000", incrementAt: flat250, ceiling: "1100" })).toBe(
      "1000.00",
    );
    expect(
      maxAllowedBidAmount({ nextBid: "1000", incrementAt: flat250, ceiling: "999.99" }),
    ).toBeNull();
  });
});

describe("decideBidAmount", () => {
  const lot = {
    nextBid: "2600.00",
    startingPrice: "2500.00",
    estimateHigh: null,
    ceiling: "100000000.00",
    increment: "100.00",
  };

  it("lets an ordinary amount through", () => {
    expect(decideBidAmount({ ...lot, committed: "2600.00" })).toEqual({ kind: "ok" });
  });

  it("asks to confirm over ten times the next bid when there is no estimate", () => {
    expect(decideBidAmount({ ...lot, committed: "26000.00" })).toEqual({ kind: "ok" });
    expect(decideBidAmount({ ...lot, committed: "26000.01" })).toEqual({
      kind: "large",
      reference: "2600.00",
      referenceKind: "next_bid",
      factor: "10",
    });
  });

  it("measures against the high estimate when it is the higher", () => {
    const withEstimate = { ...lot, estimateHigh: "5000.00" };
    expect(decideBidAmount({ ...withEstimate, committed: "50000.00" })).toEqual({ kind: "ok" });
    expect(decideBidAmount({ ...withEstimate, committed: "56000.00" })).toEqual({
      kind: "large",
      reference: "5000.00",
      referenceKind: "estimate_high",
      factor: "10",
    });
  });

  it("measures against the next bid once bidding passes the estimate", () => {
    const hot = { ...lot, nextBid: "7250.00", estimateHigh: "5000.00" };
    expect(decideBidAmount({ ...hot, committed: "72500.00" })).toEqual({ kind: "ok" });
    expect(decideBidAmount({ ...hot, committed: "72500.01" })).toMatchObject({
      kind: "large",
      referenceKind: "next_bid",
    });
  });

  it("does not ask at or below £1,000 on a low-value lot", () => {
    const small = { ...lot, nextBid: "10.00", startingPrice: "10.00", increment: "1.00" };
    expect(decideBidAmount({ ...small, committed: "150.00" })).toEqual({ kind: "ok" });
    expect(decideBidAmount({ ...small, committed: "1000.00" })).toEqual({ kind: "ok" });
    expect(decideBidAmount({ ...small, committed: "1000.01" })).toMatchObject({ kind: "large" });
  });

  it("measures against the starting price when the next bid is below it", () => {
    expect(decideBidAmount({ ...lot, nextBid: "100.00", committed: "25000.00" })).toEqual({
      kind: "ok",
    });
  });

  it("allows exactly the ceiling and refuses a penny over, without a way to confirm", () => {
    const high = { ...lot, estimateHigh: "100000000.00" };
    expect(decideBidAmount({ ...high, committed: "100000000.00" })).toEqual({ kind: "ok" });
    expect(decideBidAmount({ ...high, committed: "100000000.01" })).toEqual({
      kind: "above_ceiling",
      ceiling: "100000000.00",
      maxAllowed: "100000000.00",
    });
  });

  it("refuses the incident bid at the ceiling, not as a confirm", () => {
    expect(decideBidAmount({ ...lot, committed: "5600000000.00" })).toMatchObject({
      kind: "above_ceiling",
    });
  });

  it("uses a tiered ladder for maxAllowed when one is given", () => {
    const incrementAt: IncrementAt = (p) => (p < 10_000_000n ? 10_000n : 50_000n);
    const { increment: _increment, ...noFlat } = lot;
    expect(
      decideBidAmount({
        ...noFlat,
        incrementAt,
        nextBid: "800.00",
        startingPrice: "800.00",
        ceiling: "100700.00",
        committed: "200000.00",
      }),
    ).toMatchObject({ kind: "above_ceiling", maxAllowed: "100500.00" });
  });

  it("leaves maxAllowed empty when the lot's increment is unknown", () => {
    const { increment: _increment, ...noIncrement } = lot;
    expect(decideBidAmount({ ...noIncrement, committed: "200000000.00" })).toMatchObject({
      kind: "above_ceiling",
      maxAllowed: null,
    });
  });

  it("says the lot is at its ceiling when even the next bid is above it", () => {
    expect(decideBidAmount({ ...lot, nextBid: "100000100.00", committed: "100000100.00" })).toEqual(
      { kind: "lot_at_ceiling", ceiling: "100000000.00" },
    );
  });

  it("honours a raised ceiling up to the technical maximum", () => {
    const raised = { ...lot, ceiling: effectiveCeiling({ lotOverride: "2000000000" }) };
    expect(
      decideBidAmount({ ...raised, committed: "1000000000.00", estimateHigh: "1000000000" }),
    ).toEqual({ kind: "ok" });
    expect(decideBidAmount({ ...raised, committed: "1000000000.01" })).toMatchObject({
      kind: "above_ceiling",
    });
  });
});

describe("hammerExceedsCeiling", () => {
  it("is false at the ceiling and true one penny above", () => {
    expect(hammerExceedsCeiling("5000.00", "5000.00")).toBe(false);
    expect(hammerExceedsCeiling("5000.01", "5000.00")).toBe(true);
  });

  it("compares whole pence, not text", () => {
    expect(hammerExceedsCeiling("900.00", "10000.00")).toBe(false);
    expect(hammerExceedsCeiling("100000000.01", PLATFORM_DEFAULT_BID_CEILING)).toBe(true);
  });
});
