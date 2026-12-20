import { describe, expect, it } from "vitest";
import { parseDecimalMinorUnits } from "./minor-units";

describe("parseDecimalMinorUnits", () => {
  it.each([
    ["19.99", 1999n],
    ["1250.5", 125050n],
    ["1250", 125000n],
    [" 0.07 ", 7n],
  ])("reads %s as %s minor units", (raw, minor) => {
    expect(parseDecimalMinorUnits(raw)).toBe(minor);
  });

  it.each(["", "abc", "NaN", "1e3", "-5", "1,250.00", null, undefined])(
    "gives null for %j",
    (raw) => {
      expect(parseDecimalMinorUnits(raw)).toBeNull();
    },
  );
});
