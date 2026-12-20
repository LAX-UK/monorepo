import { describe, expect, it } from "vitest";
import { DEFAULT_COPY_RETRY_SCHEDULE, copyRetryDelayMs, copyRetryExhausted } from "./copy-retry.js";

const schedule = { baseMs: 1_000, maxMs: 10_000, maxAttempts: 4 };

describe("copyRetryDelayMs", () => {
  it("starts at the base and doubles with each failure", () => {
    expect([1, 2, 3, 4].map((n) => copyRetryDelayMs(n, schedule))).toEqual([
      1_000, 2_000, 4_000, 8_000,
    ]);
  });

  it("never waits longer than the maximum, however many failures", () => {
    expect(copyRetryDelayMs(5, schedule)).toBe(10_000);
    expect(copyRetryDelayMs(10_000, schedule)).toBe(10_000);
  });

  it("treats no failures like the first", () => {
    expect(copyRetryDelayMs(0, schedule)).toBe(1_000);
  });

  it("is half a minute at first and a few hours at most by default", () => {
    expect(copyRetryDelayMs(1)).toBe(30_000);
    expect(copyRetryDelayMs(100)).toBe(DEFAULT_COPY_RETRY_SCHEDULE.maxMs);
  });
});

describe("copyRetryExhausted", () => {
  it("is false until the cap is reached, true from it on", () => {
    expect([0, 1, 2, 3, 4, 5].map((n) => copyRetryExhausted(n, schedule))).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
    ]);
  });

  it("bounds the provider calls one document can cost to the cap", () => {
    const { maxAttempts } = DEFAULT_COPY_RETRY_SCHEDULE;
    expect(copyRetryExhausted(maxAttempts - 1)).toBe(false);
    expect(copyRetryExhausted(maxAttempts)).toBe(true);
  });
});
