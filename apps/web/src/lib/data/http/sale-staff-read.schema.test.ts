import { describe, expect, it } from "vitest";
import { parseSaleStaffRead } from "./sale-staff-read.schema";

const owned = {
  status: "draft",
  startTime: "2026-11-22T18:00:00.000Z",
  endTime: "2026-12-13T19:00:00.000Z",
  roomPaused: false,
  atgSyncEnabled: true,
  sellingPlatform: "atg",
  atgRemoteStatus: "published",
  atgLinked: true,
  atgLotCount: 265,
  atgEndedLotCount: 120,
  atgSoldLotCount: 0,
  atgBiddingClosed: false,
  atgHasSyncError: false,
  atgApprovedAt: null,
  atgClosedAt: null,
  atgPublishedAt: "2026-11-20T10:00:00.000Z",
  atgLastPolledAt: "2026-12-12T09:58:00.000Z",
  atgRemoteCheckedAt: null,
  atgRemotePublished: null,
  atgRemoteMissingAt: null,
};

describe("parseSaleStaffRead", () => {
  it("reads the facts of a sale ATG owns, keeping unread values null", () => {
    const read = parseSaleStaffRead({ state: owned, atgAuctionType: "Timed" });
    expect(read?.atgAuctionType).toBe("Timed");
    expect(read?.state).toMatchObject({
      sellingPlatform: "atg",
      atgRemoteStatus: "published",
      atgLotCount: 265,
      atgEndedLotCount: 120,
      atgRemoteCheckedAt: null,
      atgRemotePublished: null,
      atgLastPolledAt: "2026-12-12T09:58:00.000Z",
    });
  });

  it("refuses a sale ATG owns that carries no published or closed status", () => {
    expect(parseSaleStaffRead({ state: { ...owned, atgRemoteStatus: "created" } })).toBeUndefined();
    expect(parseSaleStaffRead({ state: { ...owned, atgRemoteStatus: null } })).toBeUndefined();
    const { atgRemoteStatus: _omitted, ...withoutStatus } = owned;
    expect(parseSaleStaffRead({ state: withoutStatus })).toBeUndefined();
  });

  it("keeps a linked draft as a sale ATG does not own", () => {
    const read = parseSaleStaffRead({
      state: { ...owned, sellingPlatform: "free", atgRemoteStatus: "created" },
    });
    expect(read?.state).toMatchObject({ sellingPlatform: "free", atgRemoteStatus: "created" });
    expect(read?.atgAuctionType).toBeNull();
  });

  it("reads a sale with no ATG facts at all", () => {
    const read = parseSaleStaffRead({
      state: {
        status: "scheduled",
        startTime: "2026-11-22T18:00:00.000Z",
        endTime: "2026-11-22T21:00:00.000Z",
        atgSyncEnabled: false,
      },
    });
    expect(read?.state).toEqual({
      status: "scheduled",
      startTime: "2026-11-22T18:00:00.000Z",
      endTime: "2026-11-22T21:00:00.000Z",
      atgSyncEnabled: false,
    });
  });

  it("drops a count or time that is not usable instead of reading it as 0 or now", () => {
    const read = parseSaleStaffRead({
      state: { ...owned, atgLotCount: -3, atgLastPolledAt: "yesterday", atgEndedLotCount: "5" },
    });
    expect(read?.state.atgLotCount).toBeUndefined();
    expect(read?.state.atgLastPolledAt).toBeUndefined();
    expect(read?.state.atgEndedLotCount).toBeUndefined();
  });

  it("returns nothing when the facts are missing or cannot be read", () => {
    expect(parseSaleStaffRead(undefined)).toBeUndefined();
    expect(parseSaleStaffRead({})).toBeUndefined();
    expect(parseSaleStaffRead({ state: { ...owned, status: "open" } })).toBeUndefined();
    expect(parseSaleStaffRead({ state: { ...owned, endTime: "soon" } })).toBeUndefined();
    expect(parseSaleStaffRead({ state: { ...owned, atgSyncEnabled: undefined } })).toBeUndefined();
  });
});
