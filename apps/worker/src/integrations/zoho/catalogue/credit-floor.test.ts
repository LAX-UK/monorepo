import { describe, expect, it } from "vitest";
import { belowCreditFloor, creditFloorOf } from "./credit-floor.js";

describe("credit floor", () => {
  it("is a share of the daily allowance, 20% by default", () => {
    expect(creditFloorOf(50_000, 20).floor).toBe(10_000);
    expect(creditFloorOf(12_345, 20).floor).toBe(2_469);
    expect(creditFloorOf(50_000, 0).floor).toBe(0);
  });

  it("stops a pass only on a known reading below the floor", () => {
    const floor = creditFloorOf(50_000, 20);
    expect(belowCreditFloor(null, floor)).toBe(false);
    expect(belowCreditFloor(10_000, floor)).toBe(false);
    expect(belowCreditFloor(9_999, floor)).toBe(true);
  });
});
