import { describe, expect, it } from "vitest";
import { coverTickText, formatCoverTimeLeft } from "./cover-clock.js";

describe("cover clock", () => {
  it("words the final hour with seconds", () => {
    expect(formatCoverTimeLeft(42 * 60_000 + 8_000)).toBe("42 minutes 8 seconds");
    expect(formatCoverTimeLeft(1_000)).toBe("1 second");
  });

  it("fills {words} with the time in words and {time} with the clock", () => {
    const left = 42 * 60_000 + 8_000;
    expect(coverTickText("Closes in {words}", left)).toBe("Closes in 42 minutes 8 seconds");
    expect(coverTickText("Opens in {time}", left)).toBe("Opens in 42:08");
  });
});
