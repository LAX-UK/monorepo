import { describe, expect, it } from "vitest";
import { LONDON_TIME_ZONE } from "./constants.js";
import { formatRelative, formatRelativeParts } from "./index.js";

const now = new Date("2026-11-23T12:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms);
const ahead = (ms: number) => new Date(now.getTime() + ms);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe("formatRelative (CSW-101)", () => {
  it.each([
    ["at the same moment", 0, "just now"],
    ["a millisecond short of a minute", 59_999, "just now"],
    ["exactly a minute", MINUTE, "1 minute ago"],
    ["five and a half minutes", 5 * MINUTE + 30_000, "5 minutes ago"],
    ["59 minutes", 59 * MINUTE, "59 minutes ago"],
    ["a millisecond short of an hour", HOUR - 1, "59 minutes ago"],
    ["exactly an hour", HOUR, "1 hour ago"],
    ["23 hours 59 minutes", 23 * HOUR + 59 * MINUTE, "23 hours ago"],
  ])("%s ago reads '%s'", (_label, ms, expected) => {
    expect(formatRelative(ago(ms), LONDON_TIME_ZONE, now)).toBe(expected);
  });

  it("shows the day once it is 24 hours old, never 'days ago'", () => {
    expect(formatRelative(ago(24 * HOUR), LONDON_TIME_ZONE, now)).toBe("22 Nov");
    expect(formatRelative(new Date("2026-10-31T09:00:00Z"), LONDON_TIME_ZONE, now)).toBe("31 Oct");
  });

  it("adds the year only when it is not this year's", () => {
    expect(formatRelative(new Date("2025-09-29T09:00:00Z"), LONDON_TIME_ZONE, now)).toBe(
      "29 Sep 2025",
    );
  });

  it("reads a moment a little ahead of a lagging clock as just now", () => {
    expect(formatRelative(ahead(200), LONDON_TIME_ZONE, now)).toBe("just now");
    expect(formatRelative(ahead(1_500), LONDON_TIME_ZONE, now)).toBe("just now");
    expect(formatRelative(ahead(MINUTE - 1), LONDON_TIME_ZONE, now)).toBe("just now");
  });

  it("never reads a moment clearly in the future as relative", () => {
    expect(formatRelative(ahead(MINUTE), LONDON_TIME_ZONE, now)).toBe("23 Nov");
    expect(formatRelative(ahead(2 * MINUTE), LONDON_TIME_ZONE, now)).toBe("23 Nov");
    expect(formatRelative(new Date("2026-11-26T09:00:00Z"), LONDON_TIME_ZONE, now)).toBe("26 Nov");
  });

  it("throws on an invalid date, like the other formatters, instead of printing NaN", () => {
    expect(() => formatRelative(new Date("x"), LONDON_TIME_ZONE, now)).toThrow(RangeError);
    expect(() => formatRelative(ago(MINUTE), LONDON_TIME_ZONE, new Date("x"))).toThrow(RangeError);
  });

  it("reads the day in the zone given", () => {
    const lateEvening = new Date("2026-11-21T23:30:00Z");
    expect(formatRelative(lateEvening, LONDON_TIME_ZONE, now)).toBe("21 Nov");
    expect(formatRelative(lateEvening, "Asia/Tokyo", now)).toBe("22 Nov");
  });

  it("counts real elapsed time across a clock change", () => {
    // 25 Oct 2026, 01:00 BST → 01:00 GMT: 23.5 real hours between these two moments.
    const before = new Date("2026-10-24T23:30:00Z");
    const after = new Date("2026-10-25T23:00:00Z");
    expect(formatRelative(before, LONDON_TIME_ZONE, after)).toBe("23 hours ago");
  });
});

describe("formatRelativeParts", () => {
  it("says whether it gave the relative words or the day", () => {
    expect(formatRelativeParts(ago(5 * MINUTE), LONDON_TIME_ZONE, now)).toEqual({
      text: "5 minutes ago",
      relative: true,
    });
    expect(formatRelativeParts(ago(2 * 24 * HOUR), LONDON_TIME_ZONE, now)).toEqual({
      text: "21 Nov",
      relative: false,
    });
  });
});
