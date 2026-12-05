import { staffSaleStateStatus } from "@/lib/admin/staff-kit-status";
import { type SaleStaffStateFacts, saleStaffState } from "@auction/domain";
import { ATG_RUNS_ON_HINT } from "@auction/types";
import { describe, expect, it } from "vitest";
import { saleStateLine, saleWhen } from "./sale-state-line";

const NOW = new Date("2026-12-12T10:00:00.000Z");
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

const owned = (patch: Record<string, unknown> = {}): SaleStaffStateFacts =>
  ({
    status: "draft",
    startTime: "2026-11-22T18:00:00.000Z",
    endTime: "2026-12-13T19:00:00.000Z",
    atgSyncEnabled: true,
    sellingPlatform: "atg",
    atgRemoteStatus: "published",
    atgLotCount: 265,
    atgEndedLotCount: 0,
    atgPublishedAt: minutesAgo(5000),
    atgLastPolledAt: minutesAgo(2),
    ...patch,
  }) as SaleStaffStateFacts;

function lineOf(facts: SaleStaffStateFacts, extra: { lotCount?: number } = {}) {
  const state = saleStaffState(facts, NOW);
  return {
    state,
    badge: staffSaleStateStatus(state).label,
    line: saleStateLine({
      state,
      facts,
      now: NOW,
      delivery: "Online",
      lotCount: extra.lotCount ?? 265,
      department: "Fine art",
    }),
  };
}

const text = (segments: ReadonlyArray<{ text: string }>) => segments.map((s) => s.text);

describe("sale state line", () => {
  it("adds a warning when ATG holds different dates, and not when they match or are unread", () => {
    const differ = lineOf(owned({ atgRemoteEndsAt: "2026-12-13T20:00:00.000Z" })).line.notes;
    expect(differ).toContainEqual({ text: "ATG dates differ", tone: "warning" });
    const same = lineOf(owned({ atgRemoteEndsAt: "2026-12-13T19:00:00.000Z" })).line.notes;
    expect(text(same)).not.toContain("ATG dates differ");
    expect(text(lineOf(owned()).line.notes)).not.toContain("ATG dates differ");
  });

  it("says where a live ATG sale runs and how many lots it has", () => {
    const { badge, line } = lineOf(owned());
    expect(badge).toBe("Live");
    expect(text(line.facts)).toEqual(["Fine art", "On ATG", "265 lots"]);
    expect(line.facts[2]?.hideAtLg).toBe(true);
    expect(line.facts[1]?.hint).toBe(ATG_RUNS_ON_HINT);
    expect(line.notes).toEqual([]);
  });

  it("names a private test auction", () => {
    const state = saleStaffState(owned(), NOW);
    const line = saleStateLine({
      state,
      facts: owned(),
      now: NOW,
      delivery: "Online",
      lotCount: 3,
      distribution: "private_test",
    });
    expect(text(line.facts)[0]).toBe("On ATG, private test");
  });

  it("reads Closing with the lots that have ended", () => {
    const { badge, line } = lineOf(
      owned({ endTime: "2026-12-12T08:00:00.000Z", atgEndedLotCount: 120 }),
    );
    expect(badge).toBe("Closing");
    expect(text(line.facts)).toContain("120 of 265 lots ended");
  });

  it("asks staff to close an auction whose lots have all ended", () => {
    const { badge, line } = lineOf(
      owned({
        endTime: "2026-12-12T08:00:00.000Z",
        atgEndedLotCount: 265,
        atgBiddingClosed: true,
      }),
    );
    expect(badge).toBe("Bidding closed");
    expect(text(line.notes)).toEqual(["close it on ATG"]);
  });

  it("says no lots were sent instead of asking to close", () => {
    const { badge, line } = lineOf(owned({ endTime: "2026-12-12T08:00:00.000Z", atgLotCount: 0 }), {
      lotCount: 0,
    });
    expect(badge).toBe("Bidding closed");
    expect(text(line.facts)).not.toContain("No lots yet");
    expect(text(line.notes)).toEqual(["no lots sent"]);
  });

  it("flags an upcoming sale with no lots sent", () => {
    const { badge, line } = lineOf(
      owned({ atgLotCount: 0, startTime: "2026-12-20T18:00:00.000Z" }),
    );
    expect(badge).toBe("Upcoming");
    expect(text(line.notes)).toEqual(["no lots sent"]);
  });

  it("gives the sold count and the settlement task for an ended sale, in muted text", () => {
    const { badge, line } = lineOf(
      owned({
        atgRemoteStatus: "closed",
        atgClosedAt: minutesAgo(600),
        atgLastPolledAt: minutesAgo(1),
        atgSoldLotCount: 212,
      }),
    );
    expect(badge).toBe("Ended");
    expect(text(line.facts)).toContain("212 of 265 sold");
    expect(line.notes).toEqual([{ text: "settle by hand", tone: "muted" }]);
  });

  it("adds a warning note when the last check is late", () => {
    const { badge, line } = lineOf(owned({ atgLastPolledAt: minutesAgo(25) }));
    expect(badge).toBe("Live");
    expect(line.notes).toEqual([{ text: "Last checked Sat 12 Dec, 09:35 GMT", tone: "warning" }]);
  });

  it("reads Not confirmed with the last known phase and its date", () => {
    const { badge, line } = lineOf(owned({ atgLastPolledAt: minutesAgo(90) }));
    expect(badge).toBe("Not confirmed");
    expect(line.notes).toEqual([
      { text: "Live when last checked Sat 12 Dec, 08:30 GMT", tone: "muted" },
    ]);
  });

  it("reads Changed on ATG for an auction ATG no longer shows, and says which", () => {
    const withdrawn = lineOf(
      owned({
        atgRemotePublished: false,
        atgRemoteCheckedAt: "2026-12-12T09:58:00.000Z",
      }),
    );
    expect(withdrawn.badge).toBe("Changed on ATG");
    expect(withdrawn.line.notes).toEqual([
      { text: "Not published on ATG · last checked Sat 12 Dec, 09:58 GMT", tone: "warning" },
    ]);
    const missing = lineOf(
      owned({
        atgRemoteMissingAt: "2026-12-12T09:58:00.000Z",
        atgRemoteCheckedAt: "2026-12-12T09:58:00.000Z",
      }),
    );
    expect(missing.line.notes[0]?.text).toBe(
      "Not found on ATG · last checked Sat 12 Dec, 09:58 GMT",
    );
  });

  it("prefers Changed on ATG over Not confirmed when both apply", () => {
    const { badge } = lineOf(
      owned({ atgRemotePublished: false, atgLastPolledAt: minutesAgo(200) }),
    );
    expect(badge).toBe("Changed on ATG");
  });

  it("says ATG sync is off where nothing is polled, and a sync error in danger text", () => {
    const off = lineOf(owned({ atgSyncEnabled: false }));
    expect(off.badge).toBe("Live");
    expect(text(off.line.notes)).toEqual(["ATG sync is off here"]);
    const failing = lineOf(owned({ atgHasSyncError: true }));
    expect(failing.line.notes).toEqual([{ text: "ATG sync error", tone: "danger" }]);
  });

  it("keeps the stale overlay on the bucket's phase word once the end time has passed", () => {
    const { badge, line, state } = lineOf(
      owned({ endTime: "2026-12-12T08:00:00.000Z", atgLastPolledAt: minutesAgo(120) }),
    );
    expect(badge).toBe("Not confirmed");
    expect(state.bucket).toBe("live");
    expect(line.notes[0]?.text).toMatch(/^Closing when last checked /);
  });

  it("names the phase the sale was in when last checked, not today's", () => {
    // Checked at 08:30 while open; the first lot's end (09:30) has passed since.
    const { badge, line, state } = lineOf(
      owned({ endTime: "2026-12-12T09:30:00.000Z", atgLastPolledAt: minutesAgo(90) }),
    );
    expect(badge).toBe("Not confirmed");
    expect(state.phase).toBe("closing");
    expect(line.notes[0]?.text).toBe("Live when last checked Sat 12 Dec, 08:30 GMT");
  });

  it("describes a draft linked to ATG by where it stands there", () => {
    const linked = (patch: Record<string, unknown>) =>
      lineOf({
        status: "draft",
        startTime: "2026-12-20T18:00:00.000Z",
        endTime: "2026-12-20T21:00:00.000Z",
        atgSyncEnabled: true,
        sellingPlatform: "free",
        atgLinked: true,
        ...patch,
      } as SaleStaffStateFacts);
    const notSent = linked({ atgRemoteStatus: "pending" });
    expect(notSent.badge).toBe("Draft");
    expect(text(notSent.line.facts)).toContain("Not sent to ATG yet");
    const failed = linked({ atgRemoteStatus: "pending", atgHasSyncError: true });
    expect(failed.line.facts.find((s) => s.text === "Sending to ATG failed")?.tone).toBe("danger");
    const waiting = linked({ atgRemoteStatus: "created" });
    // The line reads "Fine art · Draft on ATG · waiting for ATG approval": no lot count between.
    expect(text(waiting.line.facts)).toEqual(["Fine art", "Draft on ATG"]);
    expect(text(waiting.line.notes)).toEqual(["waiting for ATG approval"]);
    const approved = linked({ atgRemoteStatus: "created", atgApprovedAt: minutesAgo(10) });
    expect(text(approved.line.facts)).toContain("Approved on ATG");
    expect(text(approved.line.notes)).toEqual(["not published"]);
    const unsold = linked({ atgRemoteStatus: "closed" });
    expect(text(unsold.line.facts)).toContain("ATG auction ended, nothing sold");
    expect(text(unsold.line.notes)).toEqual(["can be sold on lax.bid"]);
    expect(unsold.badge).toBe("Draft");
  });

  it("adds Room paused to a live LAX sale whose room is paused", () => {
    const facts: SaleStaffStateFacts = {
      status: "active",
      startTime: "2026-12-12T09:00:00.000Z",
      endTime: "2026-12-12T17:00:00.000Z",
      atgSyncEnabled: true,
      roomPaused: true,
    };
    const { badge, line } = lineOf(facts, { lotCount: 12 });
    expect(badge).toBe("Live");
    expect(text(line.notes)).toEqual(["Room paused"]);
  });
});

describe("sale when", () => {
  const base = {
    atgAuctionType: null,
    startsAt: "2026-12-20T18:00:00.000Z",
    endsAt: "2026-12-20T21:00:00.000Z",
    now: NOW,
  } as const;

  it.each([
    ["draft", "Starts", "2026-12-20T18:00:00.000Z"],
    ["upcoming", "Starts", "2026-12-20T18:00:00.000Z"],
    ["live", "Ends", "2026-12-20T21:00:00.000Z"],
    ["closing", "Ends", "2026-12-20T21:00:00.000Z"],
    ["bidding_closed", "Ends", "2026-12-20T21:00:00.000Z"],
    ["ended", "Ended", "2026-12-20T21:00:00.000Z"],
    ["cancelled", "Planned for", "2026-12-20T18:00:00.000Z"],
  ] as const)("a LAX sale in phase %s says %s", (phase, label, at) => {
    expect(saleWhen({ ...base, state: { phase, runsOn: "lax" } })).toEqual({
      phoneLabel: label,
      phoneAt: at,
      endsNote: null,
    });
  });

  it("says First lot ends before a timed ATG auction's end, and First lot ended after it", () => {
    const timed = { ...base, atgAuctionType: "Timed" as const };
    expect(
      saleWhen({
        ...timed,
        state: { phase: "live", runsOn: "atg" },
        endsAt: "2026-12-13T19:00:00.000Z",
      }),
    ).toMatchObject({ phoneLabel: "First lot ends", endsNote: "First lot ends" });
    expect(
      saleWhen({
        ...timed,
        state: { phase: "closing", runsOn: "atg" },
        endsAt: "2026-12-12T08:00:00.000Z",
      }),
    ).toMatchObject({ phoneLabel: "First lot ended", endsNote: "First lot ended" });
    expect(
      saleWhen({
        ...timed,
        state: { phase: "bidding_closed", runsOn: "atg" },
        endsAt: "2026-12-12T08:00:00.000Z",
      }),
    ).toMatchObject({ phoneLabel: "First lot ended" });
  });

  it("says Ended on the phone once a timed ATG sale has ended, and keeps naming the first lot in the Ends cell", () => {
    expect(
      saleWhen({
        ...base,
        atgAuctionType: "Timed",
        state: { phase: "ended", runsOn: "atg" },
        endsAt: "2026-12-12T08:00:00.000Z",
      }),
    ).toEqual({
      phoneLabel: "Ended",
      phoneAt: "2026-12-12T08:00:00.000Z",
      endsNote: "First lot ended",
    });
  });

  it("follows a live ATG auction like a LAX sale, without First lot", () => {
    expect(
      saleWhen({ ...base, atgAuctionType: "Live", state: { phase: "live", runsOn: "atg" } }),
    ).toMatchObject({ phoneLabel: "Ends", endsNote: null });
  });
});
