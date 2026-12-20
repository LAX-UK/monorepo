import { describe, expect, it } from "vitest";
import { formatMoney } from "./format";

/*
 * Every shape of input the callers pass to `formatMoney`: numbers and decimal strings from the API,
 * half-penny and three-decimal floats (where rounding the binary value differs from rounding the
 * decimal text), negatives, zero, large values, missing values, and each currency in use. The
 * expected text is written out, so a change of formatter cannot move any of it.
 */
const GBP_CASES: Array<[string | number, string]> = [
  [0, "£0.00"],
  [-0, "£0.00"],
  ["0", "£0.00"],
  ["0.00", "£0.00"],
  [1234.5, "£1,234.50"],
  ["1234.5", "£1,234.50"],
  ["1234.50", "£1,234.50"],
  [19.999, "£20.00"],
  [-19.999, "−£20.00"],
  [-0.004, "£0.00"],
  ["-0.004", "£0.00"],
  [-1234.5, "−£1,234.50"],
  ["-12", "−£12.00"],
  [2.675, "£2.68"],
  [1.005, "£1.01"],
  [0.005, "£0.01"],
  [1.115, "£1.12"],
  [10.075, "£10.08"],
  [8.345, "£8.35"],
  [1e9, "£1,000,000,000.00"],
  ["999999999999.99", "£999,999,999,999.99"],
  [12_000, "£12,000.00"],
  ["7750", "£7,750.00"],
  ["undefined", "—"],
  ["null", "—"],
  ["", "—"],
  [Number.NaN, "—"],
  ["Price on request", "Price on request"],
];

describe("formatMoney text for every caller shape", () => {
  for (const [input, expected] of GBP_CASES) {
    it(`GBP ${JSON.stringify(input)} -> ${expected}`, () => {
      expect(formatMoney(input)).toBe(expected);
    });
  }

  it("keeps each currency's own symbol and decimals", () => {
    expect(formatMoney(1234.5, "USD")).toBe("US$1,234.50");
    expect(formatMoney(1234.5, "EUR")).toBe("€1,234.50");
    expect(formatMoney("2.675", "EUR")).toBe("€2.68");
    expect(formatMoney(-1234.5, "USD")).toBe("−US$1,234.50");
    expect(formatMoney(1234.5, "JPY")).toBe("JP¥1,235");
    expect(formatMoney(-1234.5, "JPY")).toBe("−JP¥1,235");
    expect(formatMoney(0.4, "JPY")).toBe("JP¥0");
  });

  it("reads a currency code in any case and falls back to pounds for a bad one", () => {
    expect(formatMoney(5, " eur ")).toBe("€5.00");
    expect(formatMoney(5, "euro")).toBe("£5.00");
    expect(formatMoney(5, "")).toBe("£5.00");
  });
});
