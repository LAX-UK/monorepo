import { describe, expect, it } from "vitest";
import { coverTickText, formatCoverClock } from "./cover-clock.js";

describe("cover clock", () => {
  it("counts the final hour as a clock", () => {
    expect(formatCoverClock(42 * 60_000 + 8_000)).toBe("42:08");
  });

  it("fills {time} with the clock", () => {
    expect(coverTickText("Opens in {time}", 42 * 60_000 + 8_000)).toBe("Opens in 42:08");
  });
});
