import type { AtgSaleOwnershipSnapshot, Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { ExportStaffStateReader } from "./export-staff-state.reader.js";

const sale = (id: string, status: Sale["status"]) =>
  ({
    id,
    status,
    startTime: new Date("2026-12-01T10:00:00.000Z"),
    endTime: new Date("2026-12-20T10:00:00.000Z"),
  }) as Sale;

const ownership = {
  saleStatus: "draft",
  atgRemoteStatus: "published",
  atgLinked: true,
  sellingPlatform: "atg",
  atgLotCount: 2,
  atgEndedLotCount: 0,
  atgSoldLotCount: 0,
} as unknown as AtgSaleOwnershipSnapshot;

function setup() {
  const getSaleOwnerships = vi.fn(
    async (ids: string[]) =>
      new Map(ids.filter((id) => id === "atg").map((id) => [id, ownership] as const)),
  );
  const getLotResults = vi.fn(
    async () =>
      new Map([["lot_atg", { outcome: "open", hammerPrice: null, numberOfBids: 0 }]]) as never,
  );
  const findByIds = vi.fn(async (ids: string[]) => ids.map((id) => sale(id, "draft")));
  const findPausedSaleIds = vi.fn(async () => new Set<string>());
  const reader = new ExportStaffStateReader({
    saleRepo: { findByIds },
    channelReader: { getSaleOwnerships, getLotResults },
    pausedRooms: { findPausedSaleIds },
    atgSyncEnabled: true,
  });
  return { reader, getSaleOwnerships, getLotResults, findByIds };
}

describe("ExportStaffStateReader", () => {
  it("reads the ownership of the draft sales of a page in one query", async () => {
    const { reader, getSaleOwnerships } = setup();
    const reads = await reader.forSales([
      sale("atg", "draft"),
      sale("lax_draft", "draft"),
      sale("lax_live", "active"),
    ]);
    expect(getSaleOwnerships).toHaveBeenCalledTimes(1);
    expect(getSaleOwnerships).toHaveBeenCalledWith(["atg", "lax_draft"]);
    expect(reads.get("atg")?.state).toMatchObject({ sellingPlatform: "atg" });
    expect(reads.get("lax_live")?.state.status).toBe("active");
  });

  it("reads the sales and results of the draft lots of a page in one query each", async () => {
    const { reader, findByIds, getLotResults } = setup();
    const lots = [
      { id: "lot_atg", status: "draft", saleId: "atg" },
      { id: "lot_atg_2", status: "draft", saleId: "atg" },
      { id: "lot_live", status: "active", saleId: "lax_live" },
    ] as Lot[];
    const reads = await reader.forLots(lots);
    expect(findByIds).toHaveBeenCalledTimes(1);
    expect(findByIds).toHaveBeenCalledWith(["atg"]);
    expect(getLotResults).toHaveBeenCalledTimes(1);
    expect([...reads.keys()]).toEqual(["lot_atg"]);
  });

  it("reads nothing for a page with no draft lot", async () => {
    const { reader, findByIds } = setup();
    expect(await reader.forLots([{ id: "a", status: "active", saleId: "s" }] as Lot[])).toEqual(
      new Map(),
    );
    expect(findByIds).not.toHaveBeenCalled();
  });
});
