import { saleStaffState } from "@auction/domain";
import type { ISaleroomPausedReader } from "@auction/persistence/interfaces";
import type { AtgSaleOwnershipSnapshot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import {
  SaleStaffStateFactsService,
  buildSaleStaffStateFacts,
} from "./sale-staff-state-facts.service.js";

const NOW = new Date("2026-12-12T10:00:00.000Z");

const sale = (patch: Partial<Sale> = {}) =>
  ({
    id: "sale_1",
    status: "draft",
    startTime: new Date("2026-11-22T18:00:00.000Z"),
    endTime: "2026-12-13T19:00:00.000Z",
    ...patch,
  }) as Pick<Sale, "id" | "status" | "startTime" | "endTime">;

const ownership = (patch: Partial<AtgSaleOwnershipSnapshot> = {}): AtgSaleOwnershipSnapshot => ({
  saleStatus: "draft",
  atgRemoteStatus: "published",
  atgLinked: true,
  atgSoldLotCount: 0,
  sellingPlatform: "atg",
  atgDistribution: "public_marketplace",
  saleStartTime: "2026-12-01T10:00:00.000Z",
  saleEndTime: "2026-12-20T10:00:00.000Z",
  atgLotCount: 265,
  atgEndedLotCount: 120,
  atgApprovedAt: "2026-11-20T09:00:00.000Z",
  atgPublishedAt: "2026-11-20T10:00:00.000Z",
  atgClosedAt: null,
  atgLastPolledAt: "2026-12-12T09:58:00.000Z",
  atgRemoteCheckedAt: "2026-12-12T09:58:00.000Z",
  atgRemotePublished: true,
  atgRemoteMissingAt: null,
  atgHasSyncError: false,
  atgAuctionType: "Timed",
  ...patch,
});

const context = { roomPaused: false, atgSyncEnabled: true };

describe("buildSaleStaffStateFacts", () => {
  it("carries a sale ATG owns with its remote status and every fact the rule reads", () => {
    const facts = buildSaleStaffStateFacts(sale(), ownership(), context);
    expect(facts).toMatchObject({
      sellingPlatform: "atg",
      atgRemoteStatus: "published",
      atgLotCount: 265,
      atgEndedLotCount: 120,
      atgSyncEnabled: true,
      atgRemotePublished: true,
      atgLastPolledAt: "2026-12-12T09:58:00.000Z",
      startTime: "2026-11-22T18:00:00.000Z",
      endTime: "2026-12-13T19:00:00.000Z",
    });
    expect(saleStaffState(facts, NOW)).toMatchObject({ runsOn: "atg", phase: "live" });
  });

  it("reads a closed ATG auction as ended", () => {
    const facts = buildSaleStaffStateFacts(
      sale(),
      ownership({
        atgRemoteStatus: "closed",
        atgSoldLotCount: 212,
        atgClosedAt: "2026-12-10T00:00:00.000Z",
      }),
      context,
    );
    expect(facts.sellingPlatform).toBe("atg");
    expect(saleStaffState(facts, NOW).phase).toBe("ended");
  });

  it("reports bidding closed only when every lot sent has ended", () => {
    const open = buildSaleStaffStateFacts(sale(), ownership({ atgEndedLotCount: 264 }), context);
    const done = buildSaleStaffStateFacts(sale(), ownership({ atgEndedLotCount: 265 }), context);
    const none = buildSaleStaffStateFacts(
      sale(),
      ownership({ atgLotCount: 0, atgEndedLotCount: 0 }),
      context,
    );
    expect([open, done, none].map((f) => f.atgBiddingClosed)).toEqual([false, true, false]);
  });

  it("never makes a sale ATG-owned without a published or closed remote status", () => {
    const facts = buildSaleStaffStateFacts(
      sale(),
      ownership({ atgRemoteStatus: "created" }),
      context,
    );
    expect(facts.sellingPlatform).toBeUndefined();
    expect(saleStaffState(facts, NOW)).toMatchObject({ runsOn: "lax", atgStep: "approved" });
  });

  it("keeps a linked draft ATG does not own as a LAX sale with its ATG step", () => {
    const facts = buildSaleStaffStateFacts(
      sale(),
      ownership({
        sellingPlatform: "free",
        atgRemoteStatus: "pending",
        atgApprovedAt: null,
        atgHasSyncError: true,
      }),
      context,
    );
    expect(facts.sellingPlatform).toBe("free");
    expect(saleStaffState(facts, NOW)).toMatchObject({ runsOn: "lax", atgStep: "send_failed" });
  });

  it("counts a draft with a pending link row as linked, though no ATG auction exists yet", () => {
    const facts = buildSaleStaffStateFacts(
      sale(),
      ownership({
        sellingPlatform: "free",
        atgRemoteStatus: "pending",
        atgLinked: false,
        atgApprovedAt: null,
      }),
      context,
    );
    expect(facts.atgLinked).toBe(true);
    expect(saleStaffState(facts, NOW)).toMatchObject({ atgStep: "not_sent" });
  });

  it("does not count a sale with no link row as linked", () => {
    const facts = buildSaleStaffStateFacts(
      sale(),
      ownership({ sellingPlatform: "free", atgRemoteStatus: null, atgLinked: false }),
      context,
    );
    expect(facts.atgLinked).toBe(false);
    expect(saleStaffState(facts, NOW).atgStep).toBeUndefined();
  });

  it("gives a sale with no ATG row only its own facts", () => {
    const facts = buildSaleStaffStateFacts(sale({ status: "scheduled" }), undefined, context);
    expect(facts).toEqual({
      status: "scheduled",
      startTime: "2026-11-22T18:00:00.000Z",
      endTime: "2026-12-13T19:00:00.000Z",
      roomPaused: false,
      atgSyncEnabled: true,
    });
  });

  it("reads a sale with no end time as ending when it starts, never as empty facts", () => {
    const facts = buildSaleStaffStateFacts(
      sale({ status: "scheduled", endTime: undefined as never }),
      undefined,
      context,
    );
    expect(facts.endTime).toBe("2026-11-22T18:00:00.000Z");
  });

  it("passes on that ATG sync is off", () => {
    const facts = buildSaleStaffStateFacts(sale(), ownership(), {
      roomPaused: false,
      atgSyncEnabled: false,
    });
    expect(saleStaffState(facts, NOW).freshness).toBe("sync_off");
  });
});

describe("SaleStaffStateFactsService", () => {
  it("asks for the paused rooms once, for the live sales only", async () => {
    const findPausedSaleIds = vi.fn(
      async (ids: string[]) => new Set(ids.filter((id) => id === "live_2")),
    );
    const rooms: ISaleroomPausedReader = { findPausedSaleIds };
    const service = new SaleStaffStateFactsService(rooms, true);
    const sales = [
      sale({ id: "draft_1" }),
      sale({ id: "live_1", status: "active" }),
      sale({ id: "live_2", status: "active" }),
      sale({ id: "ended_1", status: "ended" }),
    ];
    const reads = await service.forSales(sales, new Map());
    expect(findPausedSaleIds).toHaveBeenCalledTimes(1);
    expect(findPausedSaleIds).toHaveBeenCalledWith(["live_1", "live_2"]);
    expect(reads.get("live_1")?.state.roomPaused).toBe(false);
    expect(reads.get("live_2")?.state.roomPaused).toBe(true);
    expect(reads.size).toBe(4);
  });

  it("reads no rooms when no sale is live", async () => {
    const findPausedSaleIds = vi.fn(async () => new Set<string>());
    const service = new SaleStaffStateFactsService({ findPausedSaleIds }, true);
    await service.forSales([sale({ id: "d" })], new Map());
    expect(findPausedSaleIds).not.toHaveBeenCalled();
  });

  it("builds every sale's facts from the ownership already read, with its auction type", async () => {
    const service = new SaleStaffStateFactsService(null, false);
    const reads = await service.forSales(
      [sale({ id: "a" }), sale({ id: "b" })],
      new Map([["a", ownership({ atgAuctionType: "Live" })]]),
    );
    expect(reads.get("a")).toMatchObject({
      atgAuctionType: "Live",
      state: { sellingPlatform: "atg", atgSyncEnabled: false },
    });
    expect(reads.get("b")).toMatchObject({ atgAuctionType: null });
  });
});
