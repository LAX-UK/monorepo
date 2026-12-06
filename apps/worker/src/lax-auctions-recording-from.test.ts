import { describe, expect, it } from "vitest";
import { checkLaxAuctionsRecordingFrom } from "./lax-auctions-recording-from.js";

const NOW = new Date("2027-01-12T12:00:00Z");

describe("LAX_AUCTIONS_RECORDING_FROM at start-up", () => {
  it("accepts an unset value", () => {
    expect(checkLaxAuctionsRecordingFrom(undefined, NOW, NOW)).toEqual({});
  });

  it("accepts the moment it was configured", () => {
    expect(checkLaxAuctionsRecordingFrom("2027-01-12T11:55:00Z", NOW, NOW)).toEqual({});
  });

  it("accepts exactly now", () => {
    expect(checkLaxAuctionsRecordingFrom(NOW.toISOString(), NOW, NOW)).toEqual({});
  });

  it("refuses a value later than now", () => {
    const result = checkLaxAuctionsRecordingFrom("2027-01-12T12:00:01Z", NOW, NOW);
    expect(result.problem).toContain("in the future");
  });

  it("warns about a value more than a day before this start, and only then", () => {
    expect(checkLaxAuctionsRecordingFrom("2027-01-11T12:00:00Z", NOW, NOW)).toEqual({});
    expect(checkLaxAuctionsRecordingFrom("2027-01-11T11:59:59Z", NOW, NOW).warning).toContain(
      "more than a day",
    );
  });

  it("refuses something that is not a date-time", () => {
    expect(checkLaxAuctionsRecordingFrom("soon", NOW, NOW).problem).toContain("not a date-time");
  });
});
