import { describe, expect, it } from "vitest";
import { formatCount, formatExactCount } from "./index.js";

describe("formatCount", () => {
  it("writes counts in full with thousands separators", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(1284)).toBe("1,284");
    expect(formatCount(99_999)).toBe("99,999");
  });

  it("switches to compact form above 99,999 so a tab keeps its size", () => {
    expect(formatCount(312_000)).toBe("312k");
    expect(formatCount(128_400)).toBe("128k");
    expect(formatCount(1_250_000)).toBe("1m");
    expect(formatCount(2_400_000_000)).toBe("2bn");
  });

  it("rounds to the nearest whole unit", () => {
    expect(formatCount(100_000)).toBe("100k");
    expect(formatCount(999_499)).toBe("999k");
    expect(formatCount(1_500_000)).toBe("2m");
    expect(formatCount(999_500)).toBe("1m");
    expect(formatCount(999_600_000)).toBe("1bn");
  });
});

describe("formatExactCount", () => {
  it("always writes the exact number with en-GB grouping", () => {
    expect(formatExactCount(0)).toBe("0");
    expect(formatExactCount(999)).toBe("999");
    expect(formatExactCount(1234)).toBe("1,234");
    expect(formatExactCount(99_999)).toBe("99,999");
    expect(formatExactCount(100_000)).toBe("100,000");
    expect(formatExactCount(1_234_567)).toBe("1,234,567");
    expect(formatExactCount(2_400_000_000)).toBe("2,400,000,000");
  });

  it("agrees with formatCount wherever formatCount is not compact", () => {
    for (const n of [0, 7, 1284, 99_999]) expect(formatExactCount(n)).toBe(formatCount(n));
  });

  it("handles negatives and decimals", () => {
    expect(formatExactCount(-1234)).toBe(formatCount(-1234));
    expect(formatExactCount(-1234)).toBe("-1,234");
    expect(formatExactCount(1234.5)).toBe("1,234.5");
  });

  it("returns an em dash for NaN, infinities and non-numbers, as formatCount does", () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(formatExactCount(bad)).toBe("\u2014");
      expect(formatCount(bad)).toBe("\u2014");
    }
    expect(formatExactCount(undefined as unknown as number)).toBe("\u2014");
    expect(formatCount("12" as unknown as number)).toBe("\u2014");
    expect(formatCount(null as unknown as number)).toBe("\u2014");
  });

  it("does not change formatCount's compact form", () => {
    expect(formatCount(1_234_567)).toBe("1m");
  });
});
