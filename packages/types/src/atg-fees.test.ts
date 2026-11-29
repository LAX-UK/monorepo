import { describe, expect, it } from "vitest";
import {
  ATG_INTERNET_SURCHARGE_PERCENT,
  ATG_VAT_RATE_PERCENT,
  atgBuyerCharges,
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
  ])("a premium of %s is %s%% and %s%% with the surcharge and VAT", (rate, premium, total) => {
    expect(atgBuyerCharges({ buyerPremiumRate: rate })).toEqual({
      premiumPercent: premium,
      surchargePercent: "3",
      totalPercent: total,
      vatPercent: "20",
    });
  });

  it("is exact where floating point is not (0.07 + 0.03)", () => {
    expect(atgBuyerCharges({ buyerPremiumRate: "0.07" })?.totalPercent).toBe("12");
  });

  it("says nothing when the sale has premium bands", () => {
    const tiers = [{ upTo: "1000", rate: "0.2" }];
    expect(atgBuyerCharges({ buyerPremiumRate: "0.10", buyerPremiumTiers: tiers })).toBeNull();
  });

  it("treats an empty band list as no bands", () => {
    expect(atgBuyerCharges({ buyerPremiumRate: "0.10", buyerPremiumTiers: [] })).not.toBeNull();
  });

  it.each([undefined, null, "", "abc", "-0.1", "0", "0.00", "0.12345", "10%"])(
    "says nothing for the unknown rate %s",
    (rate) => {
      expect(atgBuyerCharges({ buyerPremiumRate: rate })).toBeNull();
    },
  );
});
