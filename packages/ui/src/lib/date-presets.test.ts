import { describe, expect, it } from "vitest";
import { formatLaxDay, formatLaxDayWithYear, formatLaxWhen } from "./date-presets.js";

const NOW = new Date("2026-11-01T12:00:00Z");

describe("LAX date presets", () => {
  it("writes the one date style in London time", () => {
    expect(formatLaxWhen(new Date("2026-11-12T04:49:00Z"), NOW)).toBe("Thu 12 Nov, 04:49 GMT");
  });

  it("uses London summer time, whatever the machine's zone", () => {
    expect(formatLaxWhen(new Date("2026-09-30T12:00:00Z"), NOW)).toBe("Wed 30 Sep, 13:00 BST");
  });

  it("shows the year only when it is not the current one", () => {
    expect(formatLaxWhen(new Date("2027-01-14T10:00:00Z"), NOW)).toContain("2027");
    expect(formatLaxDay(new Date("2026-11-12T04:49:00Z"), NOW)).toBe("Thu 12 Nov");
    expect(formatLaxDay(new Date("2027-01-14T10:00:00Z"), NOW)).toBe("Thu 14 Jan 2027");
  });

  it("can always show the year", () => {
    expect(formatLaxDayWithYear(new Date("2026-11-12T04:49:00Z"))).toBe("Thu 12 Nov 2026");
  });
});
