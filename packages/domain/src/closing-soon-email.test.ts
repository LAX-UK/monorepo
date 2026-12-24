import { describe, expect, it } from "vitest";
import {
  CLOSING_SOON_LIST_MAX,
  type ClosingSoonLotFacts,
  closingSoonCloseAt,
  closingSoonEmailKey,
  closingSoonRunClaimKey,
  closingSoonRunLotIds,
  closingSoonSkipReason,
  closingSoonStanding,
  groupClosingSoonLots,
  groupClosingSoonRuns,
} from "./closing-soon-email.js";

const NOW = new Date("2026-11-12T17:00:00Z");
const inMinutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

const lot = (over: Partial<ClosingSoonLotFacts> = {}): ClosingSoonLotFacts => ({
  status: "active",
  endTime: inMinutes(60),
  inRoom: false,
  saleRunning: true,
  hasHourReminder: false,
  alreadySent: false,
  ...over,
});

describe("closingSoonSkipReason", () => {
  it("sends for an open timed lot about an hour from its close", () => {
    expect(closingSoonSkipReason(lot(), NOW)).toBeNull();
  });

  it("never sends for a saleroom lot or a lot with no planned close", () => {
    expect(closingSoonSkipReason(lot({ inRoom: true }), NOW)).toBe("not_timed");
    expect(closingSoonSkipReason(lot({ endTime: null }), NOW)).toBe("not_timed");
  });

  it("skips a lot that was withdrawn, cancelled or voided", () => {
    for (const status of ["cancelled", "voided", "draft", "scheduled"] as const) {
      expect(closingSoonSkipReason(lot({ status }), NOW)).toBe("lot_not_open");
    }
  });

  it("skips a lot that has already ended, by status or by the clock, and never sends late", () => {
    expect(closingSoonSkipReason(lot({ status: "ended" }), NOW)).toBe("already_ended");
    expect(closingSoonSkipReason(lot({ endTime: inMinutes(-1) }), NOW)).toBe("already_ended");
    expect(closingSoonSkipReason(lot({ endTime: inMinutes(0) }), NOW)).toBe("already_ended");
  });

  it("skips when the sale is cancelled or not running", () => {
    expect(closingSoonSkipReason(lot({ saleRunning: false }), NOW)).toBe("sale_not_running");
  });

  it("skips for a person who set their own hour-before reminder", () => {
    expect(closingSoonSkipReason(lot({ hasHourReminder: true }), NOW)).toBe("own_reminder");
  });

  it("skips a lot already emailed to the person", () => {
    expect(closingSoonSkipReason(lot({ alreadySent: true }), NOW)).toBe("already_sent");
  });

  it("states the extended close, and skips for now when a late bid pushed it out of the window", () => {
    const extended = lot({ endTime: inMinutes(60), extendedUntil: inMinutes(65) });
    expect(closingSoonCloseAt(extended)).toEqual(inMinutes(65));
    expect(closingSoonSkipReason(extended, NOW)).toBeNull();
    const farOut = lot({ endTime: inMinutes(60), extendedUntil: inMinutes(180) });
    expect(closingSoonSkipReason(farOut, NOW)).toBe("extended_out_of_window");
  });

  it("ignores an extension that is not later than the planned close", () => {
    expect(closingSoonCloseAt({ endTime: inMinutes(60), extendedUntil: inMinutes(10) })).toEqual(
      inMinutes(60),
    );
  });
});

describe("closingSoonStanding", () => {
  it("is leading, outbid or not bid", () => {
    expect(closingSoonStanding({ hasBid: true, leads: true })).toBe("leading");
    expect(closingSoonStanding({ hasBid: true, leads: false })).toBe("outbid");
    expect(closingSoonStanding({ hasBid: false, leads: false })).toBe("not_bid");
  });
});

describe("groupClosingSoonLots", () => {
  const at = (id: string, minutes: number) => ({ id, closeAt: inMinutes(minutes) });

  it("lists lots soonest close first", () => {
    const { listed, moreCount } = groupClosingSoonLots([at("b", 61), at("a", 59)]);
    expect(listed.map((l) => l.id)).toEqual(["a", "b"]);
    expect(moreCount).toBe(0);
  });

  it("lists up to five and counts the rest", () => {
    const lots = Array.from({ length: 8 }, (_, i) => at(`l${i}`, 60 + i));
    const { listed, moreCount, more } = groupClosingSoonLots(lots);
    expect(listed).toHaveLength(CLOSING_SOON_LIST_MAX);
    expect(moreCount).toBe(3);
    expect(more.map((l) => l.id)).toEqual(["l5", "l6", "l7"]);
  });
});

describe("closingSoonRunLotIds and keys", () => {
  it("orders a person's lots by close, then id, so every row agrees on the lead", () => {
    expect(
      closingSoonRunLotIds([
        { lotId: "c", closeAt: inMinutes(61) },
        { lotId: "b", closeAt: inMinutes(60) },
        { lotId: "a", closeAt: inMinutes(60) },
      ]),
    ).toEqual(["a", "b", "c"]);
  });

  it("keys the email once per lot and person", () => {
    expect(closingSoonEmailKey("lot1", "user1")).toBe("ending_soon_email:lot1:user1");
  });
});

describe("groupClosingSoonRuns", () => {
  it("groups the lots staged in a run per person, soonest close first, with each alert's account", () => {
    const runs = groupClosingSoonRuns([
      {
        lotId: "late",
        closeAt: inMinutes(61),
        recipients: new Map<string, string | null>([
          ["u1", "org-1"],
          ["u2", null],
        ]),
      },
      { lotId: "soon", closeAt: inMinutes(60), recipients: new Map([["u1", null]]) },
    ]);
    expect(runs.get("u1")).toEqual({
      runLotIds: ["soon", "late"],
      accountByLot: { late: "org-1", soon: null },
    });
    expect(runs.get("u2")).toEqual({ runLotIds: ["late"], accountByLot: { late: null } });
    expect(runs.has("u3")).toBe(false);
  });

  it("claims a run by person and lots, whatever the order the lots are given in", () => {
    expect(closingSoonRunClaimKey("u1", ["b", "a"])).toBe(closingSoonRunClaimKey("u1", ["a", "b"]));
    expect(closingSoonRunClaimKey("u1", ["a"])).not.toBe(closingSoonRunClaimKey("u2", ["a"]));
    expect(closingSoonRunClaimKey("u1", ["a"])).not.toBe(closingSoonRunClaimKey("u1", ["a", "b"]));
  });

  it("keeps the claim key short however many lots the run has, and never joins ids that could run together", () => {
    const many = Array.from({ length: 500 }, (_, i) => `lot-${i}`);
    expect(closingSoonRunClaimKey("u1", many).length).toBeLessThan(60);
    expect(closingSoonRunClaimKey("u1", ["a,b"])).not.toBe(
      closingSoonRunClaimKey("u1", ["a", "b"]),
    );
  });
});
