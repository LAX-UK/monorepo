import { formatCount } from "@auction/ui/lax/count";
import { describe, expect, it } from "vitest";

/**
 * The Bid admin lists and boards used `new Intl.NumberFormat("en-GB")` for counts; they now use the
 * kit's `formatCount`. Below 100,000 the two give the same string, which is what the lists show.
 */
describe("staff count formatting", () => {
  const old = new Intl.NumberFormat("en-GB");

  it.each([0, 1, 9, 10, 99, 100, 999, 1_000, 1_284, 9_999, 10_000, 54_321, 99_999])(
    "formats %i the same as before",
    (value) => {
      expect(formatCount(value)).toBe(old.format(value));
    },
  );

  it("only differs from before once a count passes 99,999, where it shortens it", () => {
    expect(old.format(312_000)).toBe("312,000");
    expect(formatCount(312_000)).toBe("312k");
  });
});
