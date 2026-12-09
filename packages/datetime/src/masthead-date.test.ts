import { describe, expect, it } from "vitest";
import { formatMastheadDate } from "./masthead-date.js";

describe("formatMastheadDate", () => {
  it("names the London weekday, day and month", () => {
    expect(formatMastheadDate(new Date("2026-12-09T10:00:00Z"))).toBe("Wednesday 9 December");
  });

  it("has no year, time or comma", () => {
    expect(formatMastheadDate(new Date("2026-12-09T10:00:00Z"))).toMatch(
      /^[A-Z][a-z]+ \d{1,2} [A-Z][a-z]+$/,
    );
  });

  it("keeps the same day at 23:30 UTC in winter (GMT)", () => {
    expect(formatMastheadDate(new Date("2026-12-09T23:30:00Z"))).toBe("Wednesday 9 December");
  });

  it("moves to the next London day at 23:30 UTC in summer (BST)", () => {
    expect(formatMastheadDate(new Date("2026-07-15T23:30:00Z"))).toBe("Thursday 16 July");
  });

  it("gives the same day whatever zone the process runs in", () => {
    const original = process.env.TZ;
    try {
      for (const tz of ["Pacific/Auckland", "America/Los_Angeles", "Pacific/Kiritimati"]) {
        process.env.TZ = tz;
        expect(formatMastheadDate(new Date("2026-12-09T23:30:00Z"))).toBe("Wednesday 9 December");
        expect(formatMastheadDate(new Date("2026-07-15T23:30:00Z"))).toBe("Thursday 16 July");
      }
    } finally {
      if (original === undefined) Reflect.deleteProperty(process.env, "TZ");
      else process.env.TZ = original;
    }
  });

  it("changes day exactly at London midnight, in winter and summer", () => {
    expect(formatMastheadDate(new Date("2026-12-09T23:59:59Z"))).toBe("Wednesday 9 December");
    expect(formatMastheadDate(new Date("2026-12-10T00:00:00Z"))).toBe("Thursday 10 December");
    expect(formatMastheadDate(new Date("2026-07-15T22:59:59Z"))).toBe("Wednesday 15 July");
    expect(formatMastheadDate(new Date("2026-07-15T23:00:00Z"))).toBe("Thursday 16 July");
  });

  it("is already Monday in London at 23:30 UTC on the spring clock change", () => {
    expect(formatMastheadDate(new Date("2026-03-29T23:30:00Z"))).toBe("Monday 30 March");
  });

  it("follows the clock change days", () => {
    expect(formatMastheadDate(new Date("2026-03-29T00:30:00Z"))).toBe("Sunday 29 March");
    expect(formatMastheadDate(new Date("2026-10-24T23:30:00Z"))).toBe("Sunday 25 October");
  });
});
