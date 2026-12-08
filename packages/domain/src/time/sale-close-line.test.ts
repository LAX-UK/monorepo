import { describe, expect, it } from "vitest";
import { type SaleCloseSpec, saleCloseLineAt, saleCloseWakeMs } from "./sale-close-line-rule.js";
import { type SaleCloseLineInput, saleCloseLine } from "./sale-close-line.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = new Date("2026-12-07T12:00:00Z");
const at = (ms: number) => new Date(NOW.getTime() + ms);

function line(overrides: Partial<SaleCloseLineInput> & { in?: number }) {
  const { in: offset = 2 * DAY, ...rest } = overrides;
  return saleCloseLine({
    firstCloseAt: at(offset),
    now: NOW,
    zone: "Europe/London",
    deliveryMode: "online",
    inRoomNow: false,
    external: false,
    ...rest,
  });
}

describe("saleCloseLine: a surface that does not tick", () => {
  it("counts the final hour in minutes, never a seconds value that would freeze", () => {
    expect(line({ in: 42 * MINUTE + 8_000, ticking: false })).toMatchObject({
      kind: "countdown",
      text: "Closes in 42 minutes",
      ticksEverySecond: false,
      urgent: true,
    });
  });

  it("words everything else as a ticking surface does", () => {
    expect(line({ in: 2 * DAY, ticking: false })?.text).toBe(line({ in: 2 * DAY })?.text);
  });
});

describe("saleCloseLine: dates and counts", () => {
  it("tells the date and the zone more than seven days out", () => {
    expect(line({ firstCloseAt: new Date("2026-12-17T18:00:00Z") })).toMatchObject({
      kind: "date",
      text: "Lots close from Thu 17 Dec, 18:00 GMT",
      icon: "clock",
      urgent: false,
      ticksEverySecond: false,
    });
  });

  it("counts days and hours within a week", () => {
    expect(line({ in: 1 * DAY + 15 * HOUR + 20 * MINUTE })).toMatchObject({
      kind: "countdown",
      text: "Closes in 1 day 15 hours",
      urgent: false,
      ticksEverySecond: false,
    });
  });

  it("counts hours and minutes within a day", () => {
    expect(line({ in: 5 * HOUR + 12 * MINUTE })?.text).toBe("Closes in 5 hours 12 minutes");
  });

  it("switches from count to date just past seven days", () => {
    expect(line({ in: 7 * DAY })).toMatchObject({ kind: "countdown", text: "Closes in 7 days" });
    expect(line({ in: 7 * DAY + 1 })).toMatchObject({ kind: "date" });
  });

  it("counts seconds, urgently, in the final hour", () => {
    expect(line({ in: 42 * MINUTE + 8_000 })).toMatchObject({
      kind: "countdown",
      text: "Closes in 42 minutes 8 seconds",
      urgent: true,
      ticksEverySecond: true,
      tone: "soon",
    });
    expect(line({ in: 20_000 })).toMatchObject({ text: "Closes in 20 seconds", tone: "final" });
  });

  it("starts the seconds below one hour, not at it", () => {
    expect(line({ in: HOUR })).toMatchObject({
      text: "Closes in 1 hour",
      urgent: false,
      ticksEverySecond: false,
    });
    expect(line({ in: HOUR - 1_000 })).toMatchObject({
      text: "Closes in 59 minutes 59 seconds",
      urgent: true,
      ticksEverySecond: true,
    });
  });

  it("carries the time left for a surface that redraws", () => {
    expect(line({ in: 3 * HOUR })).toMatchObject({ msLeft: 3 * HOUR });
  });
});

describe("saleCloseLine: time zone", () => {
  const close = new Date("2026-12-17T18:00:00Z");

  it("writes the date in the sale's own zone", () => {
    expect(line({ firstCloseAt: close, zone: "Europe/London" })?.text).toBe(
      "Lots close from Thu 17 Dec, 18:00 GMT",
    );
    expect(line({ firstCloseAt: close, zone: "Africa/Cairo" })?.text).toContain("20:00");
  });

  it("names summer time in the sale's zone", () => {
    expect(
      saleCloseLine({
        firstCloseAt: new Date("2027-07-15T17:00:00Z"),
        now: new Date("2027-06-01T12:00:00Z"),
        zone: "Europe/London",
        deliveryMode: "online",
        inRoomNow: false,
        external: false,
      })?.text,
    ).toBe("Lots close from Thu 15 Jul, 18:00 BST");
  });

  it("adds the year when the date is not this year's", () => {
    expect(line({ firstCloseAt: new Date("2027-01-12T10:00:00Z") })?.text).toContain("2027");
  });
});

describe("saleCloseLine: a close that has passed", () => {
  it("says lots are closing now for an online sale, never closes now", () => {
    for (const ms of [0, -1, -21 * DAY]) {
      const result = line({ in: ms });
      expect(result).toMatchObject({ kind: "closingNow", text: "Lots closing now" });
      expect(result?.text).not.toMatch(/closes now/i);
    }
  });

  it("keeps the same words for a room or hybrid sale with no session running", () => {
    expect(line({ in: -DAY, deliveryMode: "hybrid" })?.text).toBe("Lots closing now");
    expect(line({ in: -DAY, deliveryMode: "onsite" })?.text).toBe("Lots closing now");
  });
});

describe("saleCloseLine: in the room", () => {
  it("says the room is running, with a room icon, for room and hybrid sales", () => {
    for (const deliveryMode of ["onsite", "hybrid"] as const) {
      expect(line({ in: -21 * DAY, deliveryMode, inRoomNow: true })).toMatchObject({
        kind: "inRoom",
        text: "In the room now",
        icon: "room",
        urgent: false,
      });
    }
  });

  it("holds before the planned close too, while the session runs", () => {
    expect(line({ in: 2 * DAY, deliveryMode: "hybrid", inRoomNow: true })?.text).toBe(
      "In the room now",
    );
  });

  it("ignores the flag for an online sale", () => {
    expect(line({ in: 2 * DAY, deliveryMode: "online", inRoomNow: true })?.kind).toBe("countdown");
  });
});

describe("saleCloseLine: run on ATG", () => {
  it("gives a date only, never a count, even in the final hour", () => {
    expect(line({ in: 42 * MINUTE, external: true })).toMatchObject({
      kind: "date",
      ticksEverySecond: false,
      urgent: false,
    });
    expect(line({ in: 2 * DAY, external: true })?.text).toMatch(/^Lots close from /);
  });

  it("says nothing once the date has passed, and never claims the room", () => {
    expect(line({ in: -DAY, external: true })).toBeNull();
    const withRoom = line({ in: 2 * DAY, external: true, inRoomNow: true, deliveryMode: "hybrid" });
    expect(withRoom?.kind).toBe("date");
  });
});

describe("saleCloseWakeMs", () => {
  const spec = (inMs: number, extra: Partial<SaleCloseSpec> = {}): SaleCloseSpec => ({
    firstCloseAt: at(inMs).toISOString(),
    zone: "Europe/London",
    deliveryMode: "online",
    inRoomNow: false,
    external: false,
    ...extra,
  });

  it("wakes at the next minute turn counted from the close, not from the clock", () => {
    expect(saleCloseWakeMs(spec(5 * HOUR + 12 * MINUTE + 20_000), NOW.getTime())).toBe(20_000);
    expect(saleCloseWakeMs(spec(5 * HOUR + 12 * MINUTE), NOW.getTime())).toBe(MINUTE);
  });

  it("wakes when the final hour starts, so the seconds begin on time", () => {
    expect(saleCloseWakeMs(spec(HOUR + 1), NOW.getTime())).toBe(1);
    expect(saleCloseWakeMs(spec(HOUR + 30_000), NOW.getTime())).toBe(30_000);
  });

  it("wakes each second in the final hour, aligned to the close", () => {
    expect(saleCloseWakeMs(spec(42 * MINUTE + 8_400), NOW.getTime())).toBe(400);
    expect(saleCloseWakeMs(spec(42 * MINUTE), NOW.getTime())).toBe(1_000);
  });

  it("wakes the moment the close passes, then never", () => {
    expect(saleCloseWakeMs(spec(500), NOW.getTime())).toBe(500);
    expect(saleCloseWakeMs(spec(-DAY), NOW.getTime())).toBeNull();
  });

  it("waits out a date, then looks again no later than six hours on", () => {
    expect(saleCloseWakeMs(spec(7 * DAY + 2 * HOUR), NOW.getTime())).toBe(2 * HOUR);
    expect(saleCloseWakeMs(spec(30 * DAY), NOW.getTime())).toBe(6 * HOUR);
  });

  it("never wakes for the room, or for a sale run on ATG", () => {
    const room = spec(2 * DAY, { deliveryMode: "hybrid", inRoomNow: true });
    expect(saleCloseWakeMs(room, NOW.getTime())).toBeNull();
    expect(saleCloseWakeMs(spec(30 * DAY, { external: true }), NOW.getTime())).toBeNull();
    expect(saleCloseWakeMs(spec(42 * MINUTE, { external: true }), NOW.getTime())).toBeNull();
  });
});

describe("saleCloseLineAt", () => {
  it("keeps the server's date text and counts once the date becomes a count", () => {
    const spec: SaleCloseSpec = {
      firstCloseAt: at(7 * DAY + 1).toISOString(),
      zone: "Europe/London",
      deliveryMode: "online",
      inRoomNow: false,
      external: false,
    };
    expect(
      saleCloseLineAt(spec, NOW.getTime(), "Lots close from Mon 14 Dec, 12:00 GMT")?.text,
    ).toBe("Lots close from Mon 14 Dec, 12:00 GMT");
    expect(saleCloseLineAt(spec, NOW.getTime() + 1, "ignored")?.text).toBe("Closes in 7 days");
  });
});
