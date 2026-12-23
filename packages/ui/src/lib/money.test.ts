import { describe, expect, it } from "vitest";
import {
  MINUS_SIGN,
  MONEY_RANGE_SEPARATOR,
  formatEstimateRange,
  formatGbp,
  formatGbpWhole,
  formatMajorMoney,
  formatMoney,
  formatPenceAsPounds,
  formatPriceRange,
  parsePounds,
  parsePoundsToPence,
  toDecimalAmount,
} from "./money.js";

describe("parsePoundsToPence", () => {
  it.each([
    ["25", 2500],
    ["25.5", 2550],
    ["25.50", 2550],
    ["£1,234.56", 123456],
    [" 0.01 ", 1],
    [".5", 50],
    ["12.", 1200],
  ])("reads %s as %i pence", (input, pence) => {
    expect(parsePoundsToPence(input)).toEqual({ ok: true, pence });
  });

  it("refuses more than two decimal places rather than rounding", () => {
    expect(parsePoundsToPence("1.005")).toEqual({ ok: false, reason: "too_precise" });
  });

  it.each(["", "  ", "abc", "1,23", "12.3.4", ".", "-5"])("refuses %j", (input) => {
    expect(parsePoundsToPence(input).ok).toBe(false);
  });
});

describe("parsePoundsToPence, the cases every caller relies on", () => {
  it.each([
    ["1,200", { ok: true, pence: 120000 }],
    ["1,200.50", { ok: true, pence: 120050 }],
    ["£1,200", { ok: true, pence: 120000 }],
    ["1.2", { ok: true, pence: 120 }],
    ["0.005", { ok: false, reason: "too_precise" }],
    ["", { ok: false, reason: "empty" }],
    ["-1", { ok: false, reason: "invalid" }],
    ["abc", { ok: false, reason: "invalid" }],
  ])("reads %j", (input, expected) => {
    expect(parsePoundsToPence(input)).toEqual(expected);
  });
});

describe("formatting", () => {
  it("shows pounds with two decimals and grouping", () => {
    expect(formatPenceAsPounds(123456)).toBe("1,234.56");
    expect(formatGbp(5)).toBe("£0.05");
  });
});

describe("parsePounds", () => {
  it.each([
    ["", null],
    ["£", null],
    ["5,000", 5000],
    ["£5,000", 5000],
    ["£2,500.50", 2500.5],
    ["5000", 5000],
    ["12.5", 12.5],
  ])("reads %j as %s", (text, expected) => {
    expect(parsePounds(text)).toBe(expected);
  });

  it.each(["ten", "-5", "1,00", "12.345", "5 000"])("cannot read %j", (text) => {
    expect(parsePounds(text)).toBeNaN();
  });
});

describe("formatGbpWhole", () => {
  it("drops pence that are zero, with thousands separators", () => {
    expect(formatGbpWhole(34_000)).toBe("£340");
    expect(formatGbpWhole(125_000)).toBe("£1,250");
    expect(formatGbpWhole(0)).toBe("£0");
  });

  it("keeps pence that are not zero, so nothing is rounded away", () => {
    expect(formatGbpWhole(9_950)).toBe("£99.50");
  });

  it("is only for integer pence: a fraction of a penny is rounded by Intl, not kept", () => {
    expect(formatGbpWhole(1.5)).toBe("£0.02");
  });
});

describe("formatPriceRange", () => {
  it("joins both ends with a spaced en dash, in whole pounds", () => {
    expect(formatPriceRange({ minPence: 50_000, maxPence: 500_000 })).toBe("£500 – £5,000");
  });

  it("says From or Up to when one end is open", () => {
    expect(formatPriceRange({ minPence: 50_000 })).toBe("From £500");
    expect(formatPriceRange({ maxPence: 500_000, minPence: null })).toBe("Up to £5,000");
  });

  it("treats zero as a set end, and returns null with neither", () => {
    expect(formatPriceRange({ minPence: 0, maxPence: 100_000 })).toBe("£0 – £1,000");
    expect(formatPriceRange({})).toBeNull();
  });

  it("shows both ends to the penny when either has pence, so the ends read alike", () => {
    expect(formatPriceRange({ minPence: 9_950, maxPence: 15_000 })).toBe("£99.50 – £150.00");
    expect(formatPriceRange({ minPence: 10_000, maxPence: 14_999 })).toBe("£100.00 – £149.99");
  });

  it("shows one figure when both ends agree, like an estimate", () => {
    expect(formatPriceRange({ minPence: 50_000, maxPence: 50_000 })).toBe("£500");
    expect(formatPriceRange({ minPence: 0, maxPence: 0 })).toBe("£0");
  });

  it("uses the one separator", () => {
    expect(formatPriceRange({ minPence: 100, maxPence: 200 })).toContain(MONEY_RANGE_SEPARATOR);
    expect(MONEY_RANGE_SEPARATOR).toBe(" – ");
  });
});

describe("formatEstimateRange", () => {
  it("reads an estimate in whole pounds with a spaced en dash", () => {
    expect(formatEstimateRange({ lowPence: 400_000, highPence: 600_000 })).toBe("£4,000 – £6,000");
  });

  it("shows one figure when both ends agree", () => {
    expect(formatEstimateRange({ lowPence: 400_000, highPence: 400_000 })).toBe("£4,000");
  });

  it("shows both ends to the penny when either has pence, rather than rounding", () => {
    expect(formatEstimateRange({ lowPence: 9_950, highPence: 15_000 })).toBe("£99.50 – £150.00");
    expect(formatEstimateRange({ lowPence: 9_950, highPence: 9_950 })).toBe("£99.50");
  });

  it("keeps the estimate's own currency", () => {
    expect(formatEstimateRange({ lowPence: 400_000, highPence: 600_000, currency: "EUR" })).toBe(
      "€4,000 – €6,000",
    );
  });
});

describe("formatMoney", () => {
  it.each([
    [125000, "£1,250.00"],
    [5, "£0.05"],
    [50, "£0.50"],
    [100, "£1.00"],
    [0, "£0.00"],
    [123456789, "£1,234,567.89"],
  ])("writes %i pence as %s", (minor, text) => {
    expect(formatMoney(minor)).toBe(text);
  });

  it("leads a negative amount with a true minus sign, never a hyphen", () => {
    expect(formatMoney(-2000)).toBe("\u2212£20.00");
    expect(formatMoney(-2000)).not.toContain("-");
    expect(formatMoney(-5)).toBe("\u2212£0.05");
    expect(MINUS_SIGN).toBe("\u2212");
  });

  it("gives zero, negative zero and a sub-penny negative no sign", () => {
    expect(formatMoney(-0)).toBe("£0.00");
    expect(formatMajorMoney(-0.001)).toBe("£0.00");
    expect(formatMajorMoney(-0.4, { whole: true })).toBe("£0");
  });

  it("prints each currency in its own symbol", () => {
    expect(formatMoney(125000, { currency: "EUR" })).toBe("€1,250.00");
    expect(formatMoney(125000, { currency: "USD" })).toBe("US$1,250.00");
    expect(formatMoney(-125000, { currency: "eur" })).toBe("\u2212€1,250.00");
  });

  it("scales by the currency's own decimals", () => {
    expect(formatMoney(1500, { currency: "JPY" })).toBe("JP¥1,500");
  });

  it("rounds to whole units on request", () => {
    expect(formatMoney(125049, { whole: true })).toBe("£1,250");
    expect(formatMoney(-125000, { whole: true })).toBe("\u2212£1,250");
  });

  it("rejects a malformed currency code as Intl does", () => {
    expect(() => formatMoney(100, { currency: "pounds" })).toThrow(RangeError);
  });

  it("is what formatGbp and formatMajorMoney agree with", () => {
    expect(formatGbp(-1999)).toBe(formatMoney(-1999));
    expect(formatMajorMoney(19.99)).toBe("£19.99");
  });
});

describe("one minus sign across the money helpers", () => {
  it("leads negatives with U+2212 in whole, range and estimate forms", () => {
    expect(formatGbpWhole(-1250)).toBe("−£12.50");
    expect(formatGbpWhole(-1200)).toBe("−£12");
    expect(formatPriceRange({ minPence: -1250, maxPence: 5000 })).toBe("−£12.50 – £50.00");
    expect(formatEstimateRange({ lowPence: -100, highPence: -100 })).toBe("−£1");
  });

  it("formatGbp agrees with formatMajorMoney, including a negative that rounds to zero", () => {
    expect(formatGbp(-2000)).toBe(formatMajorMoney(-20));
    expect(formatGbp(-0.4)).toBe("£0.00");
    expect(formatGbp(-0.4)).toBe(formatMajorMoney(-0.004));
  });
});

describe("toDecimalAmount", () => {
  it.each([
    [123450, "1234.50"],
    [100000000, "1000000.00"],
    [5, "0.05"],
    [0, "0.00"],
    [-2000, "-20.00"],
    [-5, "-0.05"],
  ])("writes %i pence as %j, without grouping", (pence, text) => {
    expect(toDecimalAmount(pence)).toBe(text);
  });

  it("follows the currency's own decimals", () => {
    expect(toDecimalAmount(1234, "JPY")).toBe("1234");
    expect(toDecimalAmount(-1234, "jpy")).toBe("-1234");
    expect(toDecimalAmount(1234500, "EUR")).toBe("12345.00");
    expect(toDecimalAmount(1234, "KWD")).toBe("1.234");
  });

  it("reads back through parsePoundsToPence", () => {
    expect(parsePoundsToPence(toDecimalAmount(123450))).toEqual({ ok: true, pence: 123450 });
  });

  it("refuses a fraction of a penny and unsafe numbers", () => {
    expect(() => toDecimalAmount(1.5)).toThrow(RangeError);
    expect(() => toDecimalAmount(Number.NaN)).toThrow(RangeError);
    expect(() => toDecimalAmount(2 ** 60)).toThrow(RangeError);
  });
});
