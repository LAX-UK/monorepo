import { describe, expect, it } from "vitest";
import { formatGbpPence, formatMoneyMajor, formatMoneyMajorWhole } from "./format-money.js";

describe("formatMoneyMajor", () => {
  it("formats a major-unit amount in the platform currency", () => {
    expect(formatMoneyMajor("1250.00")).toBe("£1,250.00");
    expect(formatMoneyMajor("420")).toBe("£420.00");
  });

  it("uses the given currency and falls back for an invalid code", () => {
    expect(formatMoneyMajor("10.5", "EUR")).toBe("€10.50");
    expect(formatMoneyMajor("10.5", "pounds")).toBe("£10.50");
  });

  it("returns null when there is no usable amount", () => {
    expect(formatMoneyMajor(undefined)).toBeNull();
    expect(formatMoneyMajor("")).toBeNull();
    expect(formatMoneyMajor("Another bidder placed a higher bid")).toBeNull();
  });
});

describe("formatGbpPence", () => {
  it("writes integer pence to the penny with thousands separators", () => {
    expect(formatGbpPence(125_000)).toBe("£1,250.00");
    expect(formatGbpPence(3_000)).toBe("£30.00");
    expect(formatGbpPence(1)).toBe("£0.01");
  });
});

describe("formatMoneyMajorWhole", () => {
  it("drops the pence when the amount is whole pounds", () => {
    expect(formatMoneyMajorWhole("100000000.00")).toBe("£100,000,000");
    expect(formatMoneyMajorWhole("420")).toBe("£420");
  });

  it("keeps the pence otherwise", () => {
    expect(formatMoneyMajorWhole("99999999.50")).toBe("£99,999,999.50");
  });

  it("uses the given currency and falls back for an invalid code", () => {
    expect(formatMoneyMajorWhole("10", "EUR")).toBe("€10");
    expect(formatMoneyMajorWhole("10", "pounds")).toBe("£10");
  });

  it("returns null for a missing or non-numeric amount", () => {
    expect(formatMoneyMajorWhole(null)).toBeNull();
    expect(formatMoneyMajorWhole("")).toBeNull();
    expect(formatMoneyMajorWhole("abc")).toBeNull();
  });
});
