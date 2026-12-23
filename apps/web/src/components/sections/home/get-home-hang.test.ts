import type { SaleListRow } from "@/lib/sale-list-row";
import type { Lot } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const fetchHomeLots = vi.fn<(params: Record<string, unknown>) => Promise<Lot[]>>();
vi.mock("@/components/sections/home/home-fetchers", () => ({
  fetchHomeLots: (params: Record<string, unknown>) => fetchHomeLots(params),
}));

import { getHomeHangSales } from "./get-home-hang";

const row = (id: string, status: "active" | "ended") =>
  ({ sale: { id, status }, lotCount: 180 }) as unknown as Pick<SaleListRow, "sale" | "lotCount">;

describe("getHomeHangSales", () => {
  beforeEach(() => fetchHomeLots.mockReset().mockResolvedValue([]));

  it("reads an ended sale dearest first, so a sale over 100 lots keeps its top prices", async () => {
    await getHomeHangSales(["old"], [row("old", "ended")]);
    expect(fetchHomeLots).toHaveBeenCalledWith({
      saleId: "old",
      limit: 100,
      status: "ended",
      sort: "hammerDesc",
    });
  });

  it("leaves an open sale in the API's default order", async () => {
    await getHomeHangSales(["live"], [row("live", "active")]);
    expect(fetchHomeLots).toHaveBeenCalledWith({ saleId: "live", limit: 100 });
  });
});

describe("getHomeHangSales featured lots", () => {
  const lot = (id: string, saleId: string, over: Partial<Lot> = {}) =>
    ({ id, saleId, status: "active", images: [`/${id}.jpg`], ...over }) as unknown as Lot;
  const bigSale = (id: string, featuredLotIds: string[], lotCount = 180) =>
    ({
      sale: { id, status: "active", featuredLotIds },
      lotCount,
    }) as unknown as Pick<SaleListRow, "sale" | "lotCount">;

  beforeEach(() => {
    fetchHomeLots.mockReset();
  });

  it("reads a featured lot past the first 100 and adds it", async () => {
    fetchHomeLots.mockImplementation(async (params) =>
      params.ids ? [lot("old", "live")] : [lot("a", "live")],
    );
    const [sale] = await getHomeHangSales(["live"], [bigSale("live", ["old"])]);
    expect(sale?.lots.map((l) => l.id)).toEqual(["a", "old"]);
  });

  it("reads the featured lots of every sale in one request, by sorted id", async () => {
    fetchHomeLots.mockResolvedValue([]);
    await getHomeHangSales(["s1", "s2"], [bigSale("s1", ["z", "b"]), bigSale("s2", ["m"])]);
    const byId = fetchHomeLots.mock.calls.filter(([params]) => params.ids);
    expect(byId).toEqual([[{ ids: ["b", "m", "z"], limit: 100 }]]);
  });

  it("does not double a featured lot the first read already holds", async () => {
    fetchHomeLots.mockImplementation(async (params) =>
      params.ids ? [lot("a", "live")] : [lot("a", "live"), lot("b", "live")],
    );
    const [sale] = await getHomeHangSales(["live"], [bigSale("live", ["a"])]);
    expect(sale?.lots.map((l) => l.id)).toEqual(["a", "b"]);
  });

  it("shows no featured lot the API did not return (removed, unpublished or withdrawn)", async () => {
    fetchHomeLots.mockImplementation(async (params) => (params.ids ? [] : [lot("a", "live")]));
    const [sale] = await getHomeHangSales(["live"], [bigSale("live", ["gone"])]);
    expect(sale?.lots.map((l) => l.id)).toEqual(["a"]);
  });

  it("ignores a featured id that belongs to another sale", async () => {
    fetchHomeLots.mockImplementation(async (params) =>
      params.ids ? [lot("x", "other")] : [lot("a", "live")],
    );
    const [sale] = await getHomeHangSales(["live"], [bigSale("live", ["x"])]);
    expect(sale?.lots.map((l) => l.id)).toEqual(["a"]);
  });

  it("makes no extra read for a sale whose lots all fit in the first read, or an ended one", async () => {
    fetchHomeLots.mockResolvedValue([]);
    const ended = { sale: { id: "old", status: "ended", featuredLotIds: ["q"] }, lotCount: 180 };
    await getHomeHangSales(
      ["small", "old"],
      [bigSale("small", ["a"], 40), ended as unknown as Pick<SaleListRow, "sale" | "lotCount">],
    );
    expect(fetchHomeLots.mock.calls.filter(([params]) => params.ids)).toEqual([]);
  });

  it("keeps the first 100 lots when the featured read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchHomeLots.mockImplementation(async (params) => {
      if (params.ids) throw new Error("boom");
      return [lot("a", "live")];
    });
    const [sale] = await getHomeHangSales(["live"], [bigSale("live", ["old"])]);
    expect(sale?.lots.map((l) => l.id)).toEqual(["a"]);
    expect(sale?.featuredReadFailed).toBe(true);
  });

  it("does not mark a sale whose featured read worked", async () => {
    fetchHomeLots.mockImplementation(async (params) => (params.ids ? [] : [lot("a", "live")]));
    const [sale] = await getHomeHangSales(["live"], [bigSale("live", ["gone"])]);
    expect(sale?.featuredReadFailed).toBeUndefined();
  });

  it("keeps the lots of a batch that succeeded when another batch fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    // 101 featured ids make two batches: the first 100 sorted ids, then the last one.
    const first = Array.from({ length: 100 }, (_, i) => `f${String(i).padStart(3, "0")}`);
    const last = "g-last";
    fetchHomeLots.mockImplementation(async (params) => {
      const wanted = params.ids as string[] | undefined;
      if (!wanted) return [params.saleId === "one" ? lot("a", "one") : lot("b", "two")];
      if (wanted.includes(last)) throw new Error("boom");
      return [lot("f000", "one")];
    });
    const sales = await getHomeHangSales(
      ["one", "two"],
      [bigSale("one", first), bigSale("two", [last])],
    );
    const one = sales.find((s) => s.sale.id === "one");
    const two = sales.find((s) => s.sale.id === "two");
    expect(one?.lots.map((l) => l.id)).toEqual(["a", "f000"]);
    expect(one?.featuredReadFailed).toBeUndefined();
    expect(two?.lots.map((l) => l.id)).toEqual(["b"]);
    expect(two?.featuredReadFailed).toBe(true);
  });
});
