import { toDecimalAmount } from "@auction/ui/lib/money-parse";
import { formatDecimal } from "@auction/ui/lib/number";
import { describe, expect, it } from "vitest";
import { penceToPoundsString } from "./forms/staff-form-fields";

/**
 * Strings that were built with `toFixed(2)` and now come from the kit. Each test compares the old
 * expression with the new one over the values the forms actually get.
 */

describe("starting price and pounds form values: (pence / 100).toFixed(2) -> toDecimalAmount(pence)", () => {
  /** The money field only ever emits safe whole pence (`parsePoundsToPence`). */
  const oldString = (pence: number) => (pence / 100).toFixed(2);

  it("gives the same string for every amount from £0.00 to £1,000.00, penny by penny", () => {
    for (let pence = 0; pence <= 100_000; pence++) {
      expect(toDecimalAmount(pence)).toBe(oldString(pence));
    }
  });

  it("gives the same string for large and awkward amounts up to £10bn", () => {
    const amounts = [
      1, 5, 9, 10, 99, 100, 101, 105, 110, 199, 1005, 1_000_005, 9_999_999, 12_345_678,
      9_999_999_999, 10_000_000_000, 100_000_000_000, 1_000_000_000_000,
    ];
    for (const pence of amounts) expect(toDecimalAmount(pence)).toBe(oldString(pence));
    // A spread of pseudo-random amounts across the range.
    let seed = 20_261_220;
    for (let i = 0; i < 20_000; i++) {
      seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
      const pence = Math.floor((seed / 4_294_967_296) * 1_000_000_000_000);
      expect(toDecimalAmount(pence)).toBe(oldString(pence));
    }
  });

  it("is what the form field helper returns, and empty stays empty", () => {
    expect(penceToPoundsString(120050)).toBe("1200.50");
    expect(penceToPoundsString(0)).toBe("0.00");
    expect(penceToPoundsString(5)).toBe("0.05");
    expect(penceToPoundsString(null)).toBe("");
  });

  it("has no thousands comma, so a form value still reads back as the same pence", () => {
    expect(toDecimalAmount(123_456_789)).toBe("1234567.89");
  });
});

describe("zoom and scrim strength: value.toFixed(2) -> formatDecimal(value)", () => {
  it("gives the same string for every zoom the stepper can hold (whole hundredths, 0 to 4)", () => {
    for (let hundredths = 0; hundredths <= 400; hundredths++) {
      const value = hundredths / 100;
      expect(formatDecimal(value)).toBe(value.toFixed(2));
    }
  });

  it("gives the same string for every value the stepper writes: Math.round(x * 100) / 100", () => {
    let seed = 7;
    for (let i = 0; i < 50_000; i++) {
      seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
      const value = Math.round((seed / 4_294_967_296) * 4 * 100) / 100;
      expect(formatDecimal(value)).toBe(value.toFixed(2));
    }
  });

  it("gives the same string for every scrim strength: the solver rounds to hundredths, 0 to 1", () => {
    for (let hundredths = 0; hundredths <= 100; hundredths++) {
      const strength = Math.round((hundredths / 100) * 100) / 100;
      expect(formatDecimal(strength)).toBe(strength.toFixed(2));
    }
  });

  it("reads the stepper's typed examples as before", () => {
    expect(formatDecimal(1)).toBe("1.00");
    expect(formatDecimal(1.6)).toBe("1.60");
    expect(formatDecimal(2.5)).toBe("2.50");
    expect(formatDecimal(1.05)).toBe("1.05");
    expect(formatDecimal(0.45)).toBe("0.45");
  });
});
