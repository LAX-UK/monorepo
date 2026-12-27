import { describe, expect, it } from "vitest";
import {
  COUNTDOWN_DATE_BEYOND_MS,
  COUNTDOWN_SECONDS_WITHIN_MS,
  countdownNextChangeMs,
  formatCountdown,
} from "./countdown-format.js";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("formatCountdown", () => {
  const now = new Date("2026-06-01T12:00:00Z");

  it("counts down within a week", () => {
    const left = 2 * DAY + 5 * HOUR;
    expect(formatCountdown(left, new Date(now.getTime() + left), now)).toBe("2d 5h");
    const soon = 42 * MINUTE + 10 * SECOND;
    expect(formatCountdown(soon, new Date(now.getTime() + soon), now)).toBe("42m 10s");
  });

  it("tells a moment beyond a week as a date, in London time by default", () => {
    const left = COUNTDOWN_DATE_BEYOND_MS + HOUR;
    const text = formatCountdown(left, new Date(now.getTime() + left), now);
    expect(text).not.toMatch(/^\d+d/);
    expect(text).toMatch(/Jun/);
  });
});

describe("countdownNextChangeMs", () => {
  it("is null once the end has passed", () => {
    expect(countdownNextChangeMs(0)).toBeNull();
    expect(countdownNextChangeMs(-5)).toBeNull();
  });

  it("waits until the date turns into a countdown when more than a week is left", () => {
    expect(countdownNextChangeMs(COUNTDOWN_DATE_BEYOND_MS + 5000)).toBe(5001);
  });

  it("ticks every second in the final hour", () => {
    expect(countdownNextChangeMs(COUNTDOWN_SECONDS_WITHIN_MS)).toBe(1001);
    expect(countdownNextChangeMs(30 * MINUTE + 250)).toBe(251);
  });

  it("changes on the minute between an hour and a week", () => {
    const next = countdownNextChangeMs(2 * HOUR + 30 * SECOND);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThanOrEqual(MINUTE + 1);
  });
});
