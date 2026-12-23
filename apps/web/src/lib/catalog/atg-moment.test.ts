import { describe, expect, it } from "vitest";
import { formatAtgMoment } from "./atg-moment";

const now = new Date("2026-11-27T12:00:00Z");

describe("formatAtgMoment", () => {
  it("writes the one moment style in London time", () => {
    expect(formatAtgMoment(new Date("2026-11-29T18:00:00Z"), now)).toBe("Sun 29 Nov, 18:00 GMT");
  });

  it("names summer time and adds the year when it is not this year's", () => {
    expect(formatAtgMoment(new Date("2026-07-12T18:00:00Z"), now)).toBe("Sun 12 Jul, 19:00 BST");
    expect(formatAtgMoment(new Date("2027-01-10T18:00:00Z"), now)).toBe(
      "Sun 10 Jan 2027, 18:00 GMT",
    );
  });
});
