import { describe, expect, it } from "vitest";
import { formatMoneyAmount, formatMoneyPence } from "./money-display.js";

describe("formatMoneyAmount", () => {
  it.each([
    [0, undefined, "£0.00"],
    [1, undefined, "£1.00"],
    [999.5, undefined, "£999.50"],
    [1000, undefined, "£1,000.00"],
    [1234567.89, undefined, "£1,234,567.89"],
    [-20, undefined, "-£20.00"],
    [0, { maximumFractionDigits: 0 }, "£0"],
    [999.5, { maximumFractionDigits: 0 }, "£1,000"],
    [1234567.89, { maximumFractionDigits: 0 }, "£1,234,568"],
    [-1234.5, { maximumFractionDigits: 0 }, "-£1,235"],
    [1000, { minimumFractionDigits: 0, maximumFractionDigits: 0 }, "£1,000"],
    [1234.5, { minimumFractionDigits: 2, maximumFractionDigits: 2 }, "£1,234.50"],
    [0, { currency: "EUR" }, "€0.00"],
    [1234567.89, { currency: "EUR" }, "€1,234,567.89"],
    [-20, { currency: "EUR" }, "-€20.00"],
    [1234567.89, { currency: "USD" }, "US$1,234,567.89"],
    [999.5, { currency: "USD", maximumFractionDigits: 0 }, "US$1,000"],
  ])("%s %j → %s", (amount, options, expected) => {
    expect(formatMoneyAmount(amount, options)).toBe(expected);
  });
});

describe("formatMoneyPence", () => {
  it.each([
    [0, undefined, "£0.00"],
    [1, undefined, "£0.01"],
    [99950, undefined, "£999.50"],
    [100000, undefined, "£1,000.00"],
    [123456789, undefined, "£1,234,567.89"],
    [-2000, undefined, "-£20.00"],
    [123456789, { currency: "EUR" }, "€1,234,567.89"],
    [50, { currency: "EUR" }, "€0.50"],
  ])("%s pence %j → %s", (pence, options, expected) => {
    expect(formatMoneyPence(pence, options)).toBe(expected);
  });
});
