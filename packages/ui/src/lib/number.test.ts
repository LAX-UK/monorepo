import { describe, expect, it } from "vitest";
import { formatDecimal, formatPercent } from "./number.js";

describe("formatDecimal", () => {
  it.each([
    [1.5, 2, "1.50"],
    [1234567.891, 1, "1234567.9"],
    [0.5, 0, "1"],
    [3, 0, "3"],
    [-2.25, 2, "-2.25"],
    [0, 3, "0.000"],
    [1.005, 2, "1.01"],
    [2.675, 2, "2.68"],
    [1.45, 1, "1.5"],
    [-1.005, 2, "-1.01"],
    [1e-7, 7, "0.0000001"],
  ])("writes %d to %d digits as %j", (value, digits, text) => {
    expect(formatDecimal(value, digits)).toBe(text);
  });

  it("defaults to two decimals and never groups", () => {
    expect(formatDecimal(12345.6)).toBe("12345.60");
  });

  it("drops the sign from a value that rounds to zero", () => {
    expect(formatDecimal(-0.001, 2)).toBe("0.00");
    expect(formatDecimal(-0, 1)).toBe("0.0");
  });

  it("clamps digits to 0 to 20", () => {
    expect(formatDecimal(1.5, -3)).toBe("2");
    expect(formatDecimal(1, 99)).toBe(`1.${"0".repeat(20)}`);
  });

  it("gives an em dash for a value that is not a finite number", () => {
    expect(formatDecimal(Number.NaN)).toBe("—");
    expect(formatDecimal(Number.POSITIVE_INFINITY)).toBe("—");
    expect(formatDecimal(undefined as unknown as number)).toBe("—");
  });
});

describe("formatPercent", () => {
  it.each([
    [0.256, undefined, "26%"],
    [0.256, 1, "25.6%"],
    [1, undefined, "100%"],
    [0, undefined, "0%"],
    [0.07, 0, "7%"],
    [1.5, 0, "150%"],
    [-0.1, 0, "-10%"],
    [0.285, 0, "29%"],
    [0.145, 0, "15%"],
    [0.565, 0, "57%"],
    [0.28565, 2, "28.57%"],
    [0.2855, 1, "28.6%"],
    [-0.285, 0, "-29%"],
    [-0.0001, 0, "0%"],
  ])("writes %d (digits %s) as %j", (ratio, digits, text) => {
    expect(formatPercent(ratio, digits)).toBe(text);
  });

  it("gives an em dash, without a percent sign, for a value that is not a number", () => {
    expect(formatPercent(Number.NaN)).toBe("—");
    expect(formatPercent(Number.NEGATIVE_INFINITY)).toBe("—");
  });
});
