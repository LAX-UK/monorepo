import { describe, expect, it } from "vitest";
import { decimalToMinorUnits } from "./minor-units";

describe("decimalToMinorUnits", () => {
  it.each([
    ["19.99", 1999n],
    ["1250.5", 125050n],
    ["1250", 125000n],
    [" 0.07 ", 7n],
  ])("reads %s as %s minor units", (raw, minor) => {
    expect(decimalToMinorUnits(raw)).toBe(minor);
  });

  it.each(["", "abc", "NaN", "1e3", "-5", "1,250.00", null, undefined])(
    "gives null for %j",
    (raw) => {
      expect(decimalToMinorUnits(raw)).toBeNull();
    },
  );
});
