import { describe, expect, it } from "vitest";
import { formatCurrencyTotals, formatMinorUnits } from "./format-money";

describe("formatMinorUnits", () => {
  it("formats pence and cents in their own currency", () => {
    expect(formatMinorUnits(1_240_000, "GBP")).toBe("£12,400.00");
    expect(formatMinorUnits(310_000, "EUR")).toBe("€3,100.00");
  });

  it("respects currencies without minor units", () => {
    expect(formatMinorUnits(5000, "JPY")).toContain("5,000");
  });

  it("shows an unrecognised code beside the plain figure", () => {
    expect(formatMinorUnits(1234, "ZZ9")).toBe("12.34 ZZ9");
  });
});

describe("formatCurrencyTotals", () => {
  it("lists each currency side by side without combining them", () => {
    expect(
      formatCurrencyTotals([
        { currency: "GBP", amount: 100 },
        { currency: "EUR", amount: 200 },
      ]),
    ).toBe("£1.00 · €2.00");
  });
});

describe("formatMinorUnits fallback", () => {
  it("keeps the plain figure for an unrecognised code, including negatives and large sums", () => {
    expect(formatMinorUnits(-5, "ZZ9")).toBe("-0.05 ZZ9");
    expect(formatMinorUnits(123_456_789, "ZZ9")).toBe("1234567.89 ZZ9");
    expect(formatMinorUnits(0, "ZZ9")).toBe("0.00 ZZ9");
  });

  it("never throws for a non-integer amount, and shows a dash for one that is not a number", () => {
    expect(formatMinorUnits(1050.5, "ZZ9")).toBe("10.51 ZZ9");
    expect(formatMinorUnits(Number.NaN, "ZZ9")).toBe("— ZZ9");
  });
});
