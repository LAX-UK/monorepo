import { describe, expect, it } from "vitest";
import { formatHangMoney } from "../hang/hang-money";
import {
  formatDeduction,
  formatEstimateRange,
  formatEstimateRangeShort,
  formatEstimateRangeWhole,
  formatWholeMoney,
} from "./currency";

/*
 * The text every caller of these formatters shows today, written out. The formatters are imported
 * well beyond Home, so a change of implementation must not move any of it: half-penny and
 * three-decimal floats (where rounding the binary value differs from rounding the decimal text),
 * negatives, zero, large values, and each currency the callers pass.
 */
describe("formatWholeMoney", () => {
  const cases: Array<[string | number, string, string]> = [
    ["9200", "GBP", "£9,200"],
    ["9200.5", "GBP", "£9,201"],
    [2.675, "GBP", "£3"],
    [1.005, "GBP", "£1"],
    [0.5, "GBP", "£1"],
    [0, "GBP", "£0"],
    ["-12.5", "GBP", "-£13"],
    [-0.4, "GBP", "-£0"],
    ["1000000000", "GBP", "£1,000,000,000"],
    ["8000", "USD", "US$8,000"],
    ["8000", "EUR", "€8,000"],
    ["8000", "JPY", "JP¥8,000"],
    ["8000", "eur", "€8,000"],
    ["8000", "nonsense", "£8,000"],
    ["abc", "GBP", "—"],
  ];
  for (const [amount, currency, expected] of cases) {
    it(`${JSON.stringify(amount)} ${currency} -> ${expected}`, () => {
      expect(formatWholeMoney(amount, currency)).toBe(expected);
    });
  }
});

describe("estimate ranges", () => {
  it("formatEstimateRange keeps pence and each currency", () => {
    expect(formatEstimateRange({ low: "8000", high: "12000", currency: "GBP" })).toBe(
      "£8,000.00 – £12,000.00",
    );
    expect(formatEstimateRange({ low: "99.5", high: "2.675", currency: "EUR" })).toBe(
      "€99.50 – €2.68",
    );
    expect(formatEstimateRange({ low: "1000", high: "1500", currency: "USD" })).toBe(
      "US$1,000.00 – US$1,500.00",
    );
  });

  it("formatEstimateRangeWhole rounds both ends to whole units", () => {
    expect(formatEstimateRangeWhole({ low: "8000", high: "12000", currency: "GBP" })).toBe(
      "£8,000 – £12,000",
    );
    expect(formatEstimateRangeWhole({ low: "1.005", high: "2.675", currency: "GBP" })).toBe(
      "£1 – £3",
    );
  });

  it("formatEstimateRangeShort writes the symbol once", () => {
    expect(formatEstimateRangeShort({ low: "8000", high: "12000", currency: "GBP" })).toBe(
      "£8,000–12,000",
    );
    expect(formatEstimateRangeShort({ low: "8000", high: "1e9", currency: "EUR" })).toBe(
      "€8,000–1,000,000,000",
    );
    expect(formatEstimateRangeShort({ low: "x", high: "12000", currency: "GBP" })).toBe("—");
  });
});

describe("formatDeduction", () => {
  it("is a true minus sign before the amount, to the penny", () => {
    expect(formatDeduction("960", "GBP")).toBe("−£960.00");
    expect(formatDeduction(-960, "GBP")).toBe("−£960.00");
    expect(formatDeduction(19.999, "GBP")).toBe("−£20.00");
    expect(formatDeduction(0, "GBP")).toBe("£0.00");
    expect(formatDeduction(1234.5, "USD")).toBe("−US$1,234.50");
    expect(formatDeduction("x", "GBP")).toBe("—");
  });
});

describe("formatHangMoney", () => {
  const cases: Array<[string, string, string]> = [
    ["7750", "GBP", "£7,750"],
    ["7750.00", "GBP", "£7,750"],
    ["7750.5", "GBP", "£7,750.50"],
    ["2.675", "GBP", "£2.68"],
    ["1.005", "GBP", "£1.01"],
    ["0", "GBP", "£0"],
    ["-12", "GBP", "-£12"],
    ["-12.5", "GBP", "−£12.50"],
    ["1000000000", "GBP", "£1,000,000,000"],
    ["7750", "USD", "US$7,750"],
    ["7750.5", "EUR", "€7,750.50"],
    ["7750", "JPY", "JP¥7,750"],
    ["abc", "GBP", "—"],
  ];
  for (const [amount, currency, expected] of cases) {
    it(`${amount} ${currency} -> ${expected}`, () => {
      expect(formatHangMoney(amount, currency)).toBe(expected);
    });
  }
});
