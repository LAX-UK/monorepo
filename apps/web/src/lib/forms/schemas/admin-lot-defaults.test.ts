import { describe, expect, it } from "vitest";
import { formatAutoBidStepPreset } from "./admin-lot-defaults";

/** What the form showed before the kit formatter: `toFixed(2)`, then trailing zeros dropped. */
const toFixedPreset = (n: number) => n.toFixed(2).replace(/\.?0+$/, "");

describe("formatAutoBidStepPreset", () => {
  it("shows the usual presets as the form always has", () => {
    expect(formatAutoBidStepPreset(0.5)).toBe("0.5");
    expect(formatAutoBidStepPreset(1)).toBe("1");
    expect(formatAutoBidStepPreset(2.5)).toBe("2.5");
    expect(formatAutoBidStepPreset(10)).toBe("10");
    expect(formatAutoBidStepPreset(100)).toBe("100");
    expect(formatAutoBidStepPreset(1250.75)).toBe("1250.75");
  });

  it("reads the same as toFixed(2) for every amount in pounds and pence up to £5,000", () => {
    const different: Array<[number, string, string]> = [];
    for (let pence = 0; pence <= 500_000; pence += 1) {
      const amount = pence / 100;
      const now = formatAutoBidStepPreset(amount);
      if (now !== toFixedPreset(amount)) different.push([amount, toFixedPreset(amount), now]);
    }
    expect(different).toEqual([]);
  });
});
