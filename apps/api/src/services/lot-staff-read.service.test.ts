import type { SaleStaffRead } from "@auction/domain";
import type { AtgLotPublicResult, AtgSaleOwnershipSnapshot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { LotStaffReadService } from "./lot-staff-read.service.js";
import type { ISaleStaffStateFactsService } from "./sale-staff-state-facts.service.js";

const sale = (id: string, status: "draft" | "active" = "draft") => ({
  id,
  status,
  startTime: new Date("2026-12-01T18:00:00Z"),
  endTime: new Date("2026-12-20T18:00:00Z"),
});

const ownership = (sellingPlatform: "atg" | "lax"): AtgSaleOwnershipSnapshot =>
  ({
    saleStatus: "draft",
    atgRemoteStatus: sellingPlatform === "atg" ? "published" : null,
    sellingPlatform,
  }) as AtgSaleOwnershipSnapshot;

const result = (
  outcome: AtgLotPublicResult["outcome"],
  hammerPrice: string | null = null,
  numberOfBids = 0,
): AtgLotPublicResult => ({ outcome, hammerPrice, numberOfBids });

function setup(ownerships: Array<[string, AtgSaleOwnershipSnapshot]>) {
  const getSaleOwnerships = vi.fn(async () => new Map(ownerships));
  const getLotResults = vi.fn(
    async () =>
      new Map([
        ["lot_open", result("open")],
        ["lot_sold", result("sold", "9200.00", 7)],
        ["lot_lax", result("open")],
      ]),
  );
  const forSales = vi.fn(
    async (sales: ReadonlyArray<{ id: string }>) =>
      new Map(
        sales.map((s) => [s.id, { state: { sale: s.id }, atgAuctionType: null } as never]),
      ) as Map<string, SaleStaffRead>,
  );
  const service = new LotStaffReadService({ getSaleOwnerships, getLotResults }, {
    forSales,
  } as ISaleStaffStateFactsService);
  return { service, getSaleOwnerships, getLotResults, forSales };
}

const lots = [
  { id: "lot_open", status: "draft" as const, saleId: "sale_atg" },
  { id: "lot_sold", status: "draft" as const, saleId: "sale_atg" },
  { id: "lot_unsent", status: "draft" as const, saleId: "sale_atg" },
  { id: "lot_lax", status: "draft" as const, saleId: "sale_lax" },
  { id: "lot_live", status: "active" as const, saleId: "sale_atg" },
  { id: "lot_loose", status: "draft" as const, saleId: null },
];
const salesById = new Map([sale("sale_atg"), sale("sale_lax")].map((s) => [s.id, s]));

describe("LotStaffReadService", () => {
  it("reads the sale facts and the outcome of each lot sent to a sale ATG owns", async () => {
    const { service } = setup([
      ["sale_atg", ownership("atg")],
      ["sale_lax", ownership("lax")],
    ]);
    const read = await service.forLots(lots, salesById);
    expect([...read.keys()].sort()).toEqual(["lot_open", "lot_sold"]);
    expect(read.get("lot_open")).toEqual({
      sale: { sale: "sale_atg" },
      outcome: "open",
      hammerPrice: null,
      numberOfBids: 0,
    });
    expect(read.get("lot_sold")).toMatchObject({
      outcome: "sold",
      hammerPrice: "9200.00",
      numberOfBids: 7,
    });
  });

  it("leaves out a lot never sent to ATG, a lot of a LAX sale, and a lot LAX already runs", async () => {
    const { service } = setup([
      ["sale_atg", ownership("atg")],
      ["sale_lax", ownership("lax")],
    ]);
    const read = await service.forLots(lots, salesById);
    for (const id of ["lot_unsent", "lot_lax", "lot_live", "lot_loose"]) {
      expect(read.has(id)).toBe(false);
    }
  });

  it("makes one read of each kind for the whole page, only for sales ATG owns", async () => {
    const { service, getSaleOwnerships, getLotResults, forSales } = setup([
      ["sale_atg", ownership("atg")],
      ["sale_lax", ownership("lax")],
    ]);
    await service.forLots(lots, salesById);
    expect(getSaleOwnerships).toHaveBeenCalledTimes(1);
    expect(getLotResults).toHaveBeenCalledTimes(1);
    expect(getLotResults).toHaveBeenCalledWith(["sale_atg"]);
    expect(forSales).toHaveBeenCalledTimes(1);
  });

  it("reads nothing when no lot is a draft in a sale", async () => {
    const { service, getSaleOwnerships } = setup([]);
    const read = await service.forLots(
      [{ id: "lot_live", status: "active", saleId: "s" }],
      salesById,
    );
    expect(read.size).toBe(0);
    expect(getSaleOwnerships).not.toHaveBeenCalled();
  });
});
