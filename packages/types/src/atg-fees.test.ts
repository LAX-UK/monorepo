import { describe, expect, it } from "vitest";
import {
  ATG_INTERNET_SURCHARGE_PERCENT,
  ATG_VAT_RATE_PERCENT,
  atgBuyerCharges,
  isAtgPremiumRate,
} from "./atg-fees.js";

describe("ATG fee constants", () => {
  it("holds the rates ATG confirmed", () => {
    expect(ATG_VAT_RATE_PERCENT).toBe(20);
    expect(ATG_INTERNET_SURCHARGE_PERCENT).toEqual({ Timed: 3, Live: null });
  });
});

describe("atgBuyerCharges", () => {
  it.each([
    ["0.10", "10", "15.6"],
    ["0.1", "10", "15.6"],
    ["0.25", "25", "33.6"],
    ["0.15", "15", "21.6"],
    ["0.125", "12.5", "18.6"],
    ["0.0875", "8.75", "14.1"],
    ["0", "0", "3.6"],
    ["0.00", "0", "3.6"],
  ])("a premium of %s is %s%% and %s%% with the surcharge and VAT", (rate, premium, total) => {
    expect(atgBuyerCharges(rate)).toEqual({
      premiumPercent: premium,
      surchargePercent: "3",
      totalPercent: total,
      vatPercent: "20",
    });
  });

  it("is exact where floating point is not (0.07 + 0.03)", () => {
    expect(atgBuyerCharges("0.07")?.totalPercent).toBe("12");
  });

  it.each([undefined, null, "", "abc", "-0.1", "0.12345", "10%"])(
    "says nothing for the unknown rate %s",
    (rate) => {
      expect(atgBuyerCharges(rate)).toBeNull();
    },
  );
});

describe("isAtgPremiumRate", () => {
  it("accepts plain fractions only", () => {
    expect(isAtgPremiumRate("0.10")).toBe(true);
    expect(isAtgPremiumRate("0")).toBe(true);
    expect(isAtgPremiumRate("10%")).toBe(false);
    expect(isAtgPremiumRate(0.1)).toBe(false);
    expect(isAtgPremiumRate(null)).toBe(false);
  });
});
