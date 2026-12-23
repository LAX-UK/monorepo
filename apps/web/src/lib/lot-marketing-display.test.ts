import { describe, expect, it } from "vitest";
import { formatLotEstimateRange } from "./lot-marketing-display";

describe("formatLotEstimateRange", () => {
  const est = { low: "4500", high: "6500", currency: "GBP" };

  it("keeps the pence for a lot LAX runs", () => {
    expect(formatLotEstimateRange(est, {})).toBe("£4,500.00 – £6,500.00");
  });

  it("shows whole pounds for a lot run on ATG, on every surface that uses it", () => {
    expect(formatLotEstimateRange(est, { atgSaleState: "live" })).toBe("£4,500 – £6,500");
    expect(formatLotEstimateRange(est, { atgSaleState: "ended" })).toBe("£4,500 – £6,500");
  });
});
