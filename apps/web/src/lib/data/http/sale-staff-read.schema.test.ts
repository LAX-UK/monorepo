import { afterEach, describe, expect, it, vi } from "vitest";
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
  it("keeps the dates ATG holds, and reads missing ones as not read", () => {
    const held = parseSaleStaffRead({
      state: {
        ...owned,
        atgRemoteStartsAt: "2026-12-01T10:00:00.000Z",
        atgRemoteEndsAt: "2026-12-13T19:00:00.000Z",
      },
      atgAuctionType: "Timed",
    });
    expect(held?.state).toMatchObject({
      atgRemoteStartsAt: "2026-12-01T10:00:00.000Z",
      atgRemoteEndsAt: "2026-12-13T19:00:00.000Z",
    });
    const none = parseSaleStaffRead({ state: owned, atgAuctionType: "Timed" });
    expect(none?.state).not.toHaveProperty("atgRemoteStartsAt");
  });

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
    vi.spyOn(console, "warn").mockImplementation(() => {});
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

  afterEach(() => vi.restoreAllMocks());

  it("returns nothing when the facts cannot be read, and logs the sale id", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseSaleStaffRead({}, "sale_9")).toBeUndefined();
    expect(parseSaleStaffRead({ state: { ...owned, status: "open" } }, "sale_10")).toBeUndefined();
    expect(parseSaleStaffRead({ state: { ...owned, endTime: "soon" } })).toBeUndefined();
    expect(parseSaleStaffRead({ state: { ...owned, atgSyncEnabled: undefined } })).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(4);
    expect(warn.mock.calls[0]?.[0]).toContain("sale_9");
    expect(warn.mock.calls[1]?.[0]).toContain("sale_10");
  });

  it("is quiet when the API sent no facts at all", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseSaleStaffRead(undefined, "sale_1")).toBeUndefined();
    expect(parseSaleStaffRead(null, "sale_1")).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });
});
