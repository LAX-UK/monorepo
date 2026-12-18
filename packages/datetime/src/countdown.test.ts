import { describe, expect, it } from "vitest";
import {
  formatCountdownShort,
  formatCountdownSpoken,
  parseCountdownSegments,
  wholeSecondsLeft,
} from "./countdown.js";

const S = 1000;
const M = 60 * S;
const H = 60 * M;
const D = 24 * H;

describe("wholeSecondsLeft", () => {
  it("rounds up and is zero when there is none", () => {
    expect(wholeSecondsLeft(1)).toBe(1);
    expect(wholeSecondsLeft(1001)).toBe(2);
    expect(wholeSecondsLeft(0)).toBe(0);
    expect(wholeSecondsLeft(-5)).toBe(0);
    expect(wholeSecondsLeft(Number.NaN)).toBe(0);
    expect(wholeSecondsLeft(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("parseCountdownSegments", () => {
  it("splits into days, hours, minutes and seconds", () => {
    expect(parseCountdownSegments(2 * D + 3 * H + 4 * M + 5 * S)).toEqual({
      days: 2,
      hours: 3,
      minutes: 4,
      seconds: 5,
    });
    expect(parseCountdownSegments(200)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 1 });
  });
});

describe("formatCountdownShort", () => {
  it("shows two units at most", () => {
    expect(formatCountdownShort(2 * D + 5 * H + 30 * M)).toBe("2d 5h");
    expect(formatCountdownShort(5 * H + 12 * M)).toBe("5h 12m");
    expect(formatCountdownShort(H)).toBe("1h 0m");
    expect(formatCountdownShort(H - S)).toBe("59m 59s");
    expect(formatCountdownShort(42 * M + 10 * S)).toBe("42m 10s");
    expect(formatCountdownShort(45 * S)).toBe("45s");
    expect(formatCountdownShort(200)).toBe("1s");
    expect(formatCountdownShort(0)).toBe("0s");
  });
});

describe("formatCountdownSpoken", () => {
  it("speaks to the minute with commas and plurals", () => {
    expect(formatCountdownSpoken(2 * D + 5 * H)).toBe("2 days, 5 hours");
    expect(formatCountdownSpoken(D + H)).toBe("1 day, 1 hour");
    expect(formatCountdownSpoken(H + 12 * M)).toBe("1 hour, 12 minutes");
    expect(formatCountdownSpoken(2 * H)).toBe("2 hours");
    expect(formatCountdownSpoken(M)).toBe("1 minute");
    expect(formatCountdownSpoken(30 * S)).toBe("0 minutes");
  });
});
