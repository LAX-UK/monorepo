import { describe, expect, it } from "vitest";
import { LOT_ESTIMATE_CURRENCY_MESSAGE, updateLotMarketingDetailsSchema } from "./marketing.js";

describe("lot estimate currency", () => {
  it("accepts a sterling estimate", () => {
    expect(
      updateLotMarketingDetailsSchema.safeParse({
        estimate: { low: "45000.00", high: "65000.00", currency: "GBP" },
      }).success,
    ).toBe(true);
  });

  it("rejects an estimate in another currency with a staff-readable message", () => {
    const r = updateLotMarketingDetailsSchema.safeParse({
      estimate: { low: "45000.00", high: "65000.00", currency: "USD" },
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(LOT_ESTIMATE_CURRENCY_MESSAGE);
  });
});

describe("lot estimate amounts", () => {
  const parse = (low: string, high: string) =>
    updateLotMarketingDetailsSchema.safeParse({ estimate: { low, high, currency: "GBP" } });

  it.each(["5k", "1,00", "1e3", "?", " ", "", "£1,000.50"])("refuses %j", (text) => {
    expect(parse(text, "9000.00").success).toBe(false);
    expect(parse("1000.00", text).success).toBe(false);
  });

  it("accepts decimal amounts", () => {
    expect(parse("1000", "1000.50").success).toBe(true);
  });
});
