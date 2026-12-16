import { formatStaffNumber } from "@auction/staff-ui";
import { describe, expect, it } from "vitest";

/**
 * The Bid admin lists and boards format counts with `new Intl.NumberFormat("en-GB")`; the kit's
 * `formatStaffNumber` must give the exact same string at every size, including 100,000 and up.
 */
describe("staff count formatting", () => {
  const old = new Intl.NumberFormat("en-GB");

  it.each([
    0, 1, 9, 10, 99, 100, 999, 1_000, 1_284, 9_999, 10_000, 54_321, 99_999, 100_000, 123_456,
    312_000, 1_000_000, 12_345_678,
  ])("formats %i exactly as before", (value) => {
    expect(formatStaffNumber(value)).toBe(old.format(value));
  });

  it("keeps the exact figure past 99,999", () => {
    expect(formatStaffNumber(123_456)).toBe("123,456");
  });
});
