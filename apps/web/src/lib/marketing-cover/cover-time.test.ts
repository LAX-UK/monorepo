import { describe, expect, it } from "vitest";
import { coverTimeLeft, coverTimeLine } from "./cover-time";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const now = new Date("2026-11-01T15:25:00Z");

describe("coverTimeLeft", () => {
  it("says nothing beyond 7 days or once over", () => {
    expect(coverTimeLeft(7 * DAY)).toBeNull();
    expect(coverTimeLeft(0)).toBeNull();
  });
  it("words days and hours within a week", () => {
    expect(coverTimeLeft(2 * DAY + 5 * HOUR + 10 * MIN)).toBe("2 days 5 hours");
    expect(coverTimeLeft(1 * DAY)).toBe("1 day");
  });
  it("words hours and minutes within a day", () => {
    expect(coverTimeLeft(5 * HOUR + 20 * MIN)).toBe("5 hours 20 minutes");
    expect(coverTimeLeft(2 * HOUR)).toBe("2 hours");
  });
  it("counts minutes and seconds in the final hour", () => {
    expect(coverTimeLeft(42 * MIN + 18_000)).toBe("42:18");
    expect(coverTimeLeft(9_000)).toBe("00:09");
  });
});

describe("coverTimeLine", () => {
  it("names a live sale's close and the time left", () => {
    const end = new Date(now.getTime() + 2 * DAY + 5 * HOUR);
    expect(coverTimeLine({ status: "active", start: null, end, now })).toMatchObject({
      time: "Closes in 2 days 5 hours",
    });
  });
  it("tells the close as a date beyond a week", () => {
    const end = new Date("2026-11-17T18:00:00Z");
    expect(coverTimeLine({ status: "active", start: null, end, now })).toMatchObject({
      time: "Lots close from Tue 17 Nov, 18:00 GMT",
    });
  });
  it("says lots are closing now once the first close has passed, never closes now", () => {
    const end = new Date("2026-10-30T10:00:00Z");
    expect(coverTimeLine({ status: "active", start: null, end, now })).toEqual({
      time: "Lots closing now",
    });
  });
  it("says the room is running for a room or hybrid sale with a session in progress", () => {
    const end = new Date("2026-10-30T10:00:00Z");
    expect(
      coverTimeLine({
        status: "active",
        start: null,
        end,
        now,
        deliveryMode: "hybrid",
        inRoomNow: true,
      }),
    ).toEqual({ time: "In the room now" });
  });
  it("gives a sale run on ATG a date only, and nothing once it has passed", () => {
    const soon = new Date(now.getTime() + 42 * MIN);
    expect(
      coverTimeLine({ status: "active", start: null, end: soon, now, external: true }),
    ).toEqual({ time: "Lots close from Sun 1 Nov, 16:07 GMT" });
    const past = new Date("2026-10-30T10:00:00Z");
    expect(
      coverTimeLine({ status: "active", start: null, end: past, now, external: true }),
    ).toBeNull();
  });
  it("writes the date in the sale's zone", () => {
    const end = new Date("2026-11-17T18:00:00Z");
    expect(
      coverTimeLine({ status: "active", start: null, end, now, timeZone: "Africa/Cairo" })?.time,
    ).toContain("20:00");
  });
  it("shows a date alone for a sale more than a week away", () => {
    const start = new Date("2026-11-10T21:00:00Z");
    expect(coverTimeLine({ status: "scheduled", start, end: null, now })).toEqual({
      time: "Opens Tue 10 Nov, 21:00 GMT",
    });
  });
  it("adds the time until a sale within a week opens", () => {
    const start = new Date(now.getTime() + 3 * DAY);
    expect(coverTimeLine({ status: "scheduled", start, end: null, now })).toMatchObject({
      time: expect.stringContaining("· in 3 days"),
    });
  });
  it("says when a sale ended", () => {
    expect(
      coverTimeLine({ status: "ended", start: null, end: new Date("2026-10-15T20:00:00Z"), now }),
    ).toEqual({ time: "Ended Thu 15 Oct" });
    expect(
      coverTimeLine({ status: "ended", start: null, end: new Date("2026-11-01T14:00:00Z"), now }),
    ).toEqual({ time: "Ended today, 14:00 GMT" });
  });

  it("counts every second in the final hour, from the visitor's clock", () => {
    const end = new Date(now.getTime() + 42 * MIN + 18_000);
    const line = coverTimeLine({ status: "active", start: null, end, now });
    expect(line?.time).toBe("Closes in 42 minutes 18 seconds");
    expect(line?.timeTick).toEqual({
      close: {
        firstCloseAt: end.toISOString(),
        zone: expect.any(String),
        deliveryMode: expect.anything(),
        inRoomNow: false,
        external: false,
      },
    });
  });

  it("counts down to an opening in the final hour too", () => {
    const start = new Date(now.getTime() + 5 * MIN);
    expect(coverTimeLine({ status: "scheduled", start, end: null, now })?.timeTick).toEqual({
      endsAt: start.toISOString(),
      template: expect.stringContaining("· in {time}"),
    });
  });

  it("carries the close spec above the final hour so the line can move into it", () => {
    const end = new Date(now.getTime() + 2 * HOUR);
    expect(coverTimeLine({ status: "active", start: null, end, now })?.timeTick).toEqual({
      close: expect.objectContaining({ firstCloseAt: end.toISOString() }),
    });
  });
  it("is null without the date it needs", () => {
    expect(coverTimeLine({ status: "active", start: null, end: null, now })).toBeNull();
  });
});
