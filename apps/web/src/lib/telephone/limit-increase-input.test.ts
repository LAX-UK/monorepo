import {
  LIMIT_INCREASE_ERRORS,
  decimalToPence,
  validateLimitIncrease,
} from "@/lib/telephone/limit-increase-input";
import { describe, expect, it } from "vitest";

describe("validateLimitIncrease", () => {
  it.each([
    ["12,500", 1_250_000],
    ["£12500.50", 1_250_050],
  ])("reads %s as %i pence", (raw, pence) => {
    expect(validateLimitIncrease(raw, null)).toEqual({ ok: true, pence });
  });

  it.each([
    ["", LIMIT_INCREASE_ERRORS.missing],
    ["ten grand", LIMIT_INCREASE_ERRORS.invalid],
    ["10.001", LIMIT_INCREASE_ERRORS.tooPrecise],
    ["0", LIMIT_INCREASE_ERRORS.notPositive],
  ])("explains why %j cannot be sent", (raw, error) => {
    expect(validateLimitIncrease(raw, null)).toEqual({ ok: false, error });
  });

  it("asks for more than the maximum already in place", () => {
    const current = { pence: 1_000_000, label: "£10,000.00" };
    expect(validateLimitIncrease("10000", current)).toEqual({
      ok: false,
      error: "Enter an amount above your current maximum of £10,000.00",
    });
    expect(validateLimitIncrease("10000.01", current)).toEqual({ ok: true, pence: 1_000_001 });
  });
});

describe("decimalToPence", () => {
  it("reads the API's decimal strings in whole pence", () => {
    expect(decimalToPence("10000.00")).toBe(1_000_000);
    expect(decimalToPence(null)).toBeNull();
    expect(decimalToPence("n/a")).toBeNull();
  });
});
