import { describe, expect, it } from "vitest";
import {
  MONEY_RANGE_SEPARATOR,
  formatEstimateRange,
  formatGbp,
  formatGbpWhole,
  formatPenceAsPounds,
  formatPriceRange,
  parsePounds,
  parsePoundsToPence,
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

  it("keeps the estimate's own currency", () => {
    expect(formatEstimateRange({ lowPence: 400_000, highPence: 600_000, currency: "EUR" })).toBe(
      "€4,000 – €6,000",
    );
  });
});
