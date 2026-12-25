import { describe, expect, it } from "vitest";
import { amountsWithinLimit, limitCovers } from "./bid-ladder.js";
import { isLargeMaximum, parseTypedAmount, snapTypedMaximum } from "./typed-maximum.js";

const lot = {
  auctionType: "english",
  currentPrice: "7000.00",
  startingPrice: "4200.00",
  minBidIncrement: "250.00",
} as const;

describe("parseTypedAmount", () => {
  it("reads pounds with commas, a pound sign and pence", () => {
    expect(parseTypedAmount("49,600")).toBe("49600.00");
    expect(parseTypedAmount(" £9000.5 ")).toBe("9000.50");
  });

  it("rejects anything that is not an amount", () => {
    for (const text of ["", "abc", "-5", "0", "12.345", "1e5", "9,00,0x"]) {
      expect(parseTypedAmount(text)).toBeNull();
    }
  });
});

describe("snapTypedMaximum", () => {
  it("keeps an amount that is already a valid step", () => {
    expect(snapTypedMaximum(lot, "9000")).toEqual({
      kind: "ok",
      typed: "9000.00",
      snapped: "9000.00",
      exact: true,
    });
  });

  it("snaps down to the nearest step at or below what was typed, never up", () => {
    expect(snapTypedMaximum(lot, "49,600")).toMatchObject({ snapped: "49500.00", exact: false });
    expect(snapTypedMaximum(lot, "7499.99")).toMatchObject({ snapped: "7250.00" });
  });

  it("accepts exactly the next bid", () => {
    expect(snapTypedMaximum(lot, "7250")).toMatchObject({ snapped: "7250.00", exact: true });
  });

  it("says when the amount is below the next bid", () => {
    expect(snapTypedMaximum(lot, "7249")).toEqual({ kind: "below_next", nextBid: "7250.00" });
  });

  it("tells empty from invalid", () => {
    expect(snapTypedMaximum(lot, "  ")).toEqual({ kind: "empty" });
    expect(snapTypedMaximum(lot, "lots")).toEqual({ kind: "invalid" });
  });
});

describe("limits for a typed maximum", () => {
  it("is over an agent's limit when the snapped amount exceeds what is left", () => {
    const snapped = snapTypedMaximum(lot, "9,300");
    expect(snapped.kind).toBe("ok");
    if (snapped.kind === "ok") {
      expect(limitCovers("9000.00", snapped.snapped)).toBe(false);
      expect(limitCovers("9000.00", "9000.00")).toBe(true);
    }
    expect(amountsWithinLimit(["9000.00", "9250.00"], "9000.00")).toEqual(["9000.00"]);
  });
});

describe("isLargeMaximum", () => {
  const lot = { estimateHigh: null, nextBid: "10.00", startingPrice: "10.00" };

  it("asks again over ten times the high estimate and £1,000", () => {
    const base = { estimateHigh: "9000", nextBid: "7250.00", startingPrice: "5000.00" };
    expect(isLargeMaximum({ ...base, amount: "90000.01" })).toBe(true);
    expect(isLargeMaximum({ ...base, amount: "90000.00" })).toBe(false);
  });

  it("falls back to the next bid when there is no estimate", () => {
    const base = { estimateHigh: null, nextBid: "7250.00", startingPrice: "5000.00" };
    expect(isLargeMaximum({ ...base, amount: "72500.01" })).toBe(true);
    expect(isLargeMaximum({ ...base, amount: "9000.00" })).toBe(false);
  });

  it("does not ask for a £150 maximum on a £10 lot, as the server does not", () => {
    expect(isLargeMaximum({ ...lot, amount: "150.00" })).toBe(false);
  });

  it("asks when over ten times the reference and over £1,000", () => {
    expect(isLargeMaximum({ ...lot, amount: "1000.01" })).toBe(true);
  });

  it("does not ask at exactly £1,000, or at exactly ten times the reference", () => {
    expect(isLargeMaximum({ ...lot, amount: "1000.00" })).toBe(false);
    const dear = { estimateHigh: null, nextBid: "2000.00", startingPrice: "2000.00" };
    expect(isLargeMaximum({ ...dear, amount: "20000.00" })).toBe(false);
    expect(isLargeMaximum({ ...dear, amount: "20000.01" })).toBe(true);
  });

  it("never measures below the starting price", () => {
    const low = { estimateHigh: null, nextBid: "100.00", startingPrice: "2500.00" };
    expect(isLargeMaximum({ ...low, amount: "25000.00" })).toBe(false);
  });
});
