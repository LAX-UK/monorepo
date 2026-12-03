import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import { classifyLotLifecycle, lifecycleBadge } from "./lot-lifecycle";

const HOUR = 3_600_000;
const NOW = Date.parse("2026-12-02T12:00:00Z");

function lot(status: Lot["status"], startOffset: number, endOffset: number) {
  return {
    id: "lot-1",
    status,
    startTime: new Date(NOW + startOffset),
    endTime: new Date(NOW + endOffset),
    winnerId: null,
    currentPrice: "100",
  } satisfies Parameters<typeof classifyLotLifecycle>[0];
}

const onsite = { status: "scheduled", deliveryMode: "onsite" } as const;
const hybrid = { status: "scheduled", deliveryMode: "hybrid" } as const;
const online = { status: "scheduled", deliveryMode: "online" } as const;
const upcoming = lot("scheduled", 48 * HOUR, 72 * HOUR);
const opened = lot("active", -HOUR, 8 * HOUR);
const pastEnd = lot("active", -10 * HOUR, -HOUR);

describe("classifyLotLifecycle for an in-room-only sale", () => {
  it("keeps the catalogue preview as it is", () => {
    expect(classifyLotLifecycle(lot("draft", HOUR, 2 * HOUR), onsite, NOW).kind).toBe("preLaunch");
    expect(
      classifyLotLifecycle(upcoming, { status: "draft", deliveryMode: "onsite" }, NOW).kind,
    ).toBe("preLaunch");
  });

  it("before the sale: in the room, counting to the start", () => {
    expect(classifyLotLifecycle(upcoming, onsite, NOW)).toEqual({
      kind: "inRoomUpcoming",
      msLeft: 48 * HOUR,
    });
  });

  it("the sale's time has come and the auctioneer has not started: still before the sale", () => {
    expect(classifyLotLifecycle(opened, onsite, NOW)).toEqual({
      kind: "inRoomUpcoming",
      msLeft: 0,
    });
  });

  it("the room running, lot not offered: live in the room, no clock", () => {
    expect(classifyLotLifecycle(opened, onsite, NOW, { saleroomSessionActive: true })).toEqual({
      kind: "inRoomLive",
      msLeft: null,
    });
  });

  it("the room running past the catalogue end time is still in the room", () => {
    expect(
      classifyLotLifecycle(pastEnd, onsite, NOW, {
        saleroomSessionActive: true,
        confirmClose: true,
      }).kind,
    ).toBe("inRoomLive");
  });

  it("the lot on the block", () => {
    expect(
      classifyLotLifecycle(opened, onsite, NOW, { saleroomSessionActive: true, isOnBlock: true }),
    ).toEqual({ kind: "inRoomOnBlock", msLeft: null });
  });

  it("paused is the same paused state as every other lot", () => {
    expect(classifyLotLifecycle(opened, onsite, NOW, { saleroomSessionPaused: true }).kind).toBe(
      "saleroomPaused",
    );
  });

  it("never closing and never a result from the clock: the room decides", () => {
    expect(classifyLotLifecycle(pastEnd, onsite, NOW, { confirmClose: true })).toEqual({
      kind: "inRoomLive",
      msLeft: null,
    });
  });

  it("a scheduled lot whose start has passed is in the room, not an online state", () => {
    const late = { ...lot("scheduled", -HOUR, 8 * HOUR), endTime: null };
    expect(classifyLotLifecycle(late, onsite, NOW)).toEqual({ kind: "inRoomUpcoming", msLeft: 0 });
    expect(classifyLotLifecycle(late, onsite, NOW, { saleroomSessionActive: true })).toEqual({
      kind: "inRoomLive",
      msLeft: null,
    });
  });

  it("results are the shared ones", () => {
    expect(
      classifyLotLifecycle({ ...lot("ended", -HOUR, -HOUR), winnerId: "u" }, onsite, NOW).kind,
    ).toBe("endedSold");
    expect(classifyLotLifecycle(lot("ended", -HOUR, -HOUR), onsite, NOW).kind).toBe("endedNoSale");
    expect(
      classifyLotLifecycle({ ...lot("ended", -HOUR, -HOUR), resultPending: true }, onsite, NOW)
        .kind,
    ).toBe("endedPending");
    expect(classifyLotLifecycle(lot("voided", HOUR, 2 * HOUR), onsite, NOW).kind).toBe("withdrawn");
  });

  it("badges: a quiet in-room one before the sale, the live one in the room", () => {
    expect(lifecycleBadge({ kind: "inRoomUpcoming", msLeft: 1 })).toEqual({
      label: "In the room",
      tone: "upcoming",
      pulse: false,
    });
    for (const kind of ["inRoomLive", "inRoomOnBlock"] as const) {
      expect(lifecycleBadge({ kind, msLeft: null })).toEqual({
        label: "Live · In the room",
        tone: "muted",
        pulse: true,
      });
    }
  });
});

describe("online and hybrid lots are classified as before", () => {
  it("online", () => {
    expect(classifyLotLifecycle(upcoming, online, NOW)).toEqual({
      kind: "scheduled",
      msLeft: 48 * HOUR,
    });
    expect(classifyLotLifecycle(opened, online, NOW)).toEqual({ kind: "live", msLeft: 8 * HOUR });
    expect(classifyLotLifecycle(pastEnd, online, NOW, { confirmClose: true })).toEqual({
      kind: "closing",
      msLeft: 0,
    });
  });

  it("hybrid", () => {
    expect(classifyLotLifecycle(upcoming, hybrid, NOW).kind).toBe("scheduled");
    expect(classifyLotLifecycle(opened, hybrid, NOW, { saleroomSessionActive: true })).toEqual({
      kind: "liveSaleroom",
      msLeft: null,
    });
    expect(
      classifyLotLifecycle(opened, hybrid, NOW, { saleroomSessionActive: true, isOnBlock: true })
        .kind,
    ).toBe("liveSaleroom");
    expect(classifyLotLifecycle(opened, hybrid, NOW, { saleroomSessionPaused: true }).kind).toBe(
      "saleroomPaused",
    );
  });
});
