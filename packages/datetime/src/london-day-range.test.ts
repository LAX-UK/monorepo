import { describe, expect, it } from "vitest";
import { londonDayEndExclusive, londonDayStart } from "./london-day-range.js";

const iso = (d: Date) => d.toISOString();

describe("London day range", () => {
  it("starts a winter day at 00:00Z (GMT)", () => {
    expect(iso(londonDayStart("2027-02-22"))).toBe("2027-02-22T00:00:00.000Z");
  });

  it("starts a summer day at London midnight, the hour before UTC midnight", () => {
    expect(iso(londonDayStart("2027-07-12"))).toBe("2027-07-11T23:00:00.000Z");
    // Monday 00:30 BST is inside Monday 12 Jul, not Sunday.
    expect(new Date("2027-07-11T23:30:00Z") >= londonDayStart("2027-07-12")).toBe(true);
  });

  it("starts a BST month on London midnight of the 1st", () => {
    expect(iso(londonDayStart("2027-07-01"))).toBe("2027-06-30T23:00:00.000Z");
  });

  it("ends a 'to' date at the next London midnight, across a month end", () => {
    expect(iso(londonDayEndExclusive("2027-07-31"))).toBe("2027-07-31T23:00:00.000Z");
    expect(iso(londonDayEndExclusive("2027-01-31"))).toBe("2027-02-01T00:00:00.000Z");
  });

  it("is 23 hours on the last Sunday of March (clocks forward)", () => {
    expect(iso(londonDayStart("2027-03-28"))).toBe("2027-03-28T00:00:00.000Z");
    expect(iso(londonDayEndExclusive("2027-03-28"))).toBe("2027-03-28T23:00:00.000Z");
    expect(iso(londonDayStart("2027-03-29"))).toBe("2027-03-28T23:00:00.000Z");
  });

  it("is 25 hours on the last Sunday of October (clocks back)", () => {
    expect(iso(londonDayStart("2027-10-31"))).toBe("2027-10-30T23:00:00.000Z");
    expect(iso(londonDayEndExclusive("2027-10-31"))).toBe("2027-11-01T00:00:00.000Z");
    expect(iso(londonDayStart("2027-11-01"))).toBe("2027-11-01T00:00:00.000Z");
  });

  it("ends a day exactly where the next one starts", () => {
    for (const day of ["2027-03-27", "2027-03-28", "2027-10-30", "2027-10-31", "2027-12-31"]) {
      const next = iso(londonDayEndExclusive(day));
      const [y, m, d] = day.split("-").map(Number) as [number, number, number];
      const nextKey = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
      expect(next).toBe(iso(londonDayStart(nextKey)));
    }
  });

  it("reads a day that does not exist as an Invalid Date", () => {
    expect(Number.isNaN(londonDayStart("2027-02-31").getTime())).toBe(true);
    expect(Number.isNaN(londonDayEndExclusive("2027-02-31").getTime())).toBe(true);
  });
});
