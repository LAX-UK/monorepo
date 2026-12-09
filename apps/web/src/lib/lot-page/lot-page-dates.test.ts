import { describe, expect, it } from "vitest";
import { formatInRoomDay } from "./lot-page-dates";

describe("formatInRoomDay", () => {
  const now = new Date("2026-12-09T12:00:00.000Z");

  it("words a later sale day as weekday, day and month", () => {
    expect(formatInRoomDay("2026-12-12T18:00:00.000Z", now, "Europe/London")).toBe("Sat 12 Dec");
  });

  it("says Today on the sale day", () => {
    expect(formatInRoomDay("2026-12-09T18:00:00.000Z", now, "Europe/London")).toBe("Today");
  });

  it("reads the day in the sale's zone, not UTC", () => {
    const late = new Date("2026-12-09T23:30:00.000Z");
    // 23:30 UTC is still the 9th in New York, so a start at 02:00 UTC on the 10th is today there.
    expect(formatInRoomDay("2026-12-10T02:00:00.000Z", late, "America/New_York")).toBe("Today");
    expect(formatInRoomDay("2026-12-10T02:00:00.000Z", late, "Europe/London")).toBe("Thu 10 Dec");
  });

  it("is empty for an unreadable date", () => {
    expect(formatInRoomDay("not a date", now, "Europe/London")).toBe("");
  });
});
