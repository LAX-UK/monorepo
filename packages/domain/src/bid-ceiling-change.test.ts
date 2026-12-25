import { describe, expect, it } from "vitest";
import {
  bidCeilingRefusalMessage,
  decideBidCeilingChange,
  formatCeilingMoney,
  highestLotPrice,
  priceAboveCeilingMessage,
} from "./bid-ceiling-change.js";

const base = {
  level: "lot" as const,
  currentOverride: null,
  inheritedCeiling: "100000000.00",
};

describe("decideBidCeilingChange", () => {
  it("accepts a raise and says it changed", () => {
    expect(decideBidCeilingChange({ ...base, proposed: "250000000.00" })).toEqual({
      ok: true,
      changed: true,
      value: "250000000.00",
    });
  });

  it("refuses an override below what it replaces (ceiling_below_current)", () => {
    const decision = decideBidCeilingChange({ ...base, proposed: "90000000" });
    expect(decision).toEqual({
      ok: false,
      refusal: { code: "ceiling_below_current", details: { current: "100000000.00" } },
    });
  });

  it("measures a raise against the override already set, not the level above", () => {
    const decision = decideBidCeilingChange({
      ...base,
      currentOverride: "300000000.00",
      proposed: "200000000",
    });
    expect(decision).toMatchObject({
      ok: false,
      refusal: { code: "ceiling_below_current", details: { current: "300000000.00" } },
    });
  });

  it("allows the same value as the level above", () => {
    expect(decideBidCeilingChange({ ...base, proposed: "100000000" })).toMatchObject({ ok: true });
  });

  it("refuses above the technical maximum, and allows exactly it", () => {
    expect(decideBidCeilingChange({ ...base, proposed: "1000000000.01" })).toEqual({
      ok: false,
      refusal: { code: "ceiling_above_maximum", details: { maximum: "1000000000.00" } },
    });
    expect(decideBidCeilingChange({ ...base, proposed: "1000000000" })).toMatchObject({
      ok: true,
      changed: true,
    });
  });

  it("refuses a lot ceiling below its starting price, reserve, buy-now price or high estimate", () => {
    const lotPrices = {
      startingPrice: "2500.00",
      reservePrice: "5000.00",
      buyNowPrice: null,
      estimateHigh: "120000000.00",
    };
    const decision = decideBidCeilingChange({
      ...base,
      inheritedCeiling: "1000.00",
      proposed: "110000000",
      lotPrices,
    });
    expect(decision).toEqual({
      ok: false,
      refusal: {
        code: "ceiling_below_lot_prices",
        details: { required: "120000000.00", requiredFor: "high_estimate" },
      },
    });
    expect(
      decideBidCeilingChange({
        ...base,
        inheritedCeiling: "1000.00",
        proposed: "120000000",
        lotPrices,
      }),
    ).toMatchObject({ ok: true });
  });

  it("does not check a sale against lot prices", () => {
    expect(
      decideBidCeilingChange({
        level: "sale",
        currentOverride: null,
        inheritedCeiling: "100000000.00",
        proposed: "100000001",
        lotPrices: { startingPrice: "999999999999" },
      }),
    ).toMatchObject({ ok: true });
  });

  it("lets the platform default go down, but never past zero or the maximum", () => {
    const platform = {
      level: "platform" as const,
      currentOverride: "100000000.00",
      inheritedCeiling: "100000000.00",
    };
    expect(decideBidCeilingChange({ ...platform, proposed: "50000000" })).toMatchObject({
      ok: true,
      changed: true,
      value: "50000000.00",
    });
    expect(decideBidCeilingChange({ ...platform, proposed: "2000000000" })).toMatchObject({
      ok: false,
      refusal: { code: "ceiling_above_maximum" },
    });
    expect(decideBidCeilingChange({ ...platform, proposed: "100000000" })).toEqual({
      ok: true,
      changed: false,
      value: "100000000.00",
    });
    expect(decideBidCeilingChange({ ...platform, proposed: null })).toMatchObject({ ok: false });
  });

  describe("clearing an override", () => {
    it("is allowed when nothing is above what would then apply", () => {
      expect(
        decideBidCeilingChange({
          ...base,
          currentOverride: "200000000.00",
          proposed: null,
          highestAtStake: { amount: "90000000.00", kind: "current_price" },
        }),
      ).toEqual({ ok: true, changed: true, value: null });
    });

    it("is refused when the current price is above what would then apply", () => {
      const decision = decideBidCeilingChange({
        ...base,
        currentOverride: "200000000.00",
        proposed: null,
        highestAtStake: { amount: "150000000.00", kind: "current_price" },
      });
      expect(decision).toEqual({
        ok: false,
        refusal: {
          code: "ceiling_below_current",
          details: {
            current: "100000000.00",
            required: "150000000.00",
            requiredFor: "current_price",
          },
        },
      });
    });

    it("is refused when a standing maximum is above what would then apply", () => {
      expect(
        decideBidCeilingChange({
          ...base,
          currentOverride: "200000000.00",
          proposed: null,
          highestAtStake: { amount: "100000000.01", kind: "standing_maximum" },
        }),
      ).toMatchObject({ ok: false, refusal: { details: { requiredFor: "standing_maximum" } } });
    });

    it("changes nothing when there is no override to clear", () => {
      expect(decideBidCeilingChange({ ...base, proposed: null })).toEqual({
        ok: true,
        changed: false,
        value: null,
      });
    });
  });

  it("reports an identical stored value as unchanged", () => {
    expect(
      decideBidCeilingChange({ ...base, currentOverride: "200000000.00", proposed: "200000000" }),
    ).toEqual({ ok: true, changed: false, value: "200000000.00" });
  });
});

describe("highestLotPrice", () => {
  it("names the largest price and what it is, leaving out missing ones", () => {
    expect(
      highestLotPrice({ startingPrice: "10", reservePrice: "30", estimateHigh: "20" }),
    ).toEqual({
      amount: "30.00",
      kind: "reserve",
    });
    expect(highestLotPrice({ reservePrice: null })).toBeNull();
  });
});

describe("copy", () => {
  it("formats pounds without pence when there are none", () => {
    expect(formatCeilingMoney("100000000.00")).toBe("£100,000,000");
    expect(formatCeilingMoney("1250.50")).toBe("£1,250.50");
  });

  it("says each refusal in the design's words", () => {
    expect(
      bidCeilingRefusalMessage({
        code: "ceiling_below_current",
        details: { current: "100000000.00" },
      }),
    ).toBe("The ceiling can only go up. It is £100,000,000 now.");
    expect(
      bidCeilingRefusalMessage({
        code: "ceiling_above_maximum",
        details: { maximum: "1000000000.00" },
      }),
    ).toBe("The ceiling can be at most £1,000,000,000.");
    expect(
      bidCeilingRefusalMessage({
        code: "ceiling_below_lot_prices",
        details: { required: "120000000.00", requiredFor: "high_estimate" },
      }),
    ).toBe("The ceiling must be at least the lot's high estimate (£120,000,000).");
  });

  it("names the ceiling and who can raise it when a price is over it", () => {
    expect(
      priceAboveCeilingMessage({
        label: "The starting price",
        ceiling: "100000000.00",
        level: "lot",
      }),
    ).toBe(
      "The starting price is over the bid ceiling of £100,000,000. A sales manager can raise the ceiling in the lot's bidding settings.",
    );
  });
});
