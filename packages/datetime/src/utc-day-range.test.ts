import { describe, expect, it } from "vitest";
import { isoDateEndExclusive, isoDateStart } from "./utc-day-range.js";

describe("UTC day range", () => {
  it("starts a day at UTC midnight", () => {
    expect(isoDateStart("2027-07-12").toISOString()).toBe("2027-07-12T00:00:00.000Z");
  });

  it("ends a 'to' date at the next UTC midnight, across a month end", () => {
    expect(isoDateEndExclusive("2027-07-31").toISOString()).toBe("2027-08-01T00:00:00.000Z");
  });
});
