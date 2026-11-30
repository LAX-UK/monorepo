import { hangLot } from "@/lib/hang/hang-fixtures";
import { catalogueOrder, notableOrder, soldOrder } from "@/lib/home-sections/lot-order";
import { describe, expect, it } from "vitest";

const ids = (lots: { id: string }[]) => lots.map((lot) => lot.id);

describe("catalogueOrder", () => {
  it("reads by lot number, with photographed lots first", () => {
    const lots = [
      hangLot({ id: "c", lotNumber: 3 }),
      hangLot({ id: "a", lotNumber: 1, images: [] }),
      hangLot({ id: "b", lotNumber: 2 }),
    ];
    expect(ids(catalogueOrder(lots, []))).toEqual(["b", "c", "a"]);
  });

  it("leads with the lots staff featured, in staff order", () => {
    const lots = [
      hangLot({ id: "a", lotNumber: 1 }),
      hangLot({ id: "b", lotNumber: 2 }),
      hangLot({ id: "c", lotNumber: 3 }),
    ];
    expect(ids(catalogueOrder(lots, ["c", "missing", "a"]))).toEqual(["c", "a", "b"]);
  });

  it("puts lots without a number last", () => {
    const lots = [hangLot({ id: "x", lotNumber: null }), hangLot({ id: "y", lotNumber: 9 })];
    expect(ids(catalogueOrder(lots, []))).toEqual(["y", "x"]);
  });
});

describe("soldOrder", () => {
  it("keeps sold lots only, best price first", () => {
    const lots = [
      hangLot({ id: "low", status: "ended", winnerId: "u", currentPrice: "500.00" }),
      hangLot({ id: "unsold", status: "ended", winnerId: null, currentPrice: "9000.00" }),
      hangLot({ id: "high", status: "ended", winnerId: "u", currentPrice: "7750.00" }),
      hangLot({ id: "live", status: "active", currentPrice: "100000.00" }),
    ];
    expect(ids(soldOrder(lots))).toEqual(["high", "low"]);
  });
});

describe("notableOrder", () => {
  const byCategory = (lot: { categoryId: string }) => lot.categoryId;
  const sold = (id: string, categoryId: string, price: string, over = {}) =>
    hangLot({ id, categoryId, status: "ended", hasWinner: true, currentPrice: price, ...over });

  it("ranks sold lots by hammer price and leaves out unsold and unphotographed lots", () => {
    const lots = [
      sold("low", "a", "100"),
      sold("high", "b", "900"),
      sold("bare", "c", "5000", { images: [] }),
      hangLot({ id: "unsold", status: "ended", hasWinner: false, currentPrice: "7000" }),
    ];
    expect(ids(notableOrder(lots, 2, byCategory))).toEqual(["high", "low"]);
  });

  it("takes at most two from a department before the others, then the rest", () => {
    const lots = [
      sold("p1", "paintings", "900"),
      sold("p2", "paintings", "800"),
      sold("p3", "paintings", "700"),
      sold("w1", "watches", "100"),
    ];
    expect(ids(notableOrder(lots, 2, byCategory))).toEqual(["p1", "p2", "w1", "p3"]);
  });
});
