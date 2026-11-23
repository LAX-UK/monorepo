import { describe, expect, it } from "vitest";
import { LONDON_TIME_ZONE } from "./constants.js";
import { formatRelative } from "./index.js";

const now = new Date("2026-11-23T12:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe("formatRelative (CSW-101)", () => {
  it.each([
    [0, "just now"],
    [59_999, "just now"],
    [MINUTE, "1 minute ago"],
    [5 * MINUTE + 30_000, "5 minutes ago"],
    [59 * MINUTE, "59 minutes ago"],
    [HOUR, "1 hour ago"],
    [23 * HOUR + 59 * MINUTE, "23 hours ago"],
  ])("says %ims ago as '%s'", (ms, expected) => {
    expect(formatRelative(ago(ms), now, LONDON_TIME_ZONE)).toBe(expected);
  });

  it("shows the day once it is 24 hours old, never 'days ago'", () => {
    expect(formatRelative(ago(24 * HOUR), now, LONDON_TIME_ZONE)).toBe("22 Nov");
    expect(formatRelative(new Date("2026-10-31T09:00:00Z"), now, LONDON_TIME_ZONE)).toBe("31 Oct");
  });

  it("adds the year only when it is not this year's", () => {
    expect(formatRelative(new Date("2025-09-29T09:00:00Z"), now, LONDON_TIME_ZONE)).toBe(
      "29 Sep 2025",
    );
  });

  it("never reads a future moment as relative", () => {
    expect(formatRelative(new Date("2026-11-26T09:00:00Z"), now, LONDON_TIME_ZONE)).toBe("26 Nov");
    expect(formatRelative(new Date(now.getTime() + 5 * MINUTE), now, LONDON_TIME_ZONE)).toBe(
      "23 Nov",
    );
  });

  it("reads the day in the zone given", () => {
    const lateEvening = new Date("2026-11-21T23:30:00Z");
    expect(formatRelative(lateEvening, now, LONDON_TIME_ZONE)).toBe("21 Nov");
    expect(formatRelative(lateEvening, now, "Asia/Tokyo")).toBe("22 Nov");
  });
});
