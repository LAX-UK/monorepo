import {
  allocateHomePageLots,
  claimedLotIds,
  hangIsDrawn,
  homePinnedSaleIds,
  lotPoolSaleIds,
  pinnedFirst,
  placedPoolTrace,
  planComingUpPictureReads,
} from "@/components/sections/home/get-home-data.lot-pool";
import type { LotPoolTrace } from "@/lib/home-sections/lot-pool";
import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";

const baseLot = (overrides: Partial<Lot> = {}): Lot => ({
  id: "lot-1",
  saleId: null,
  lotNumber: 1,
  title: "Test lot",
  description: null,
  medium: null,
  dimensions: null,
  images: [],
  categoryId: "c",
  auctionType: "english",
  startingPrice: "100",
  reservePrice: null,
  buyNowPrice: null,
  currentPrice: "200",
  buyerPremiumRate: "0.25",
  minBidIncrement: "10",
  dutchDecrementAmount: null,
  dutchDecrementIntervalMs: 0,
  dutchLastDecrementAt: null,
  startTime: new Date("2026-01-01T12:00:00.000Z"),
  endTime: new Date("2026-01-02T12:00:00.000Z"),
  status: "active",
  winnerId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  marketingDetails: {},
  ...overrides,
});

const lots = (n: number, prefix = "lot") =>
  Array.from({ length: n }, (_, i) => baseLot({ id: `${prefix}-${i}` }));
const ids = (xs: Lot[]) => xs.map((l) => l.id);
const sizes = { railLimit: 8, railMin: 4, railRow: 4 };

describe("allocateHomePageLots", () => {
  it("reserves the hero's lots first, so nothing below repeats them", () => {
    const pool = lots(12);
    const { hang, rail } = allocateHomePageLots({
      ...sizes,
      heroLots: [pool[0] as Lot],
      hangLots: pool.slice(0, 4),
      hangLimit: 12,
      railLots: pool,
    });
    expect(ids(hang)).toEqual(["lot-1", "lot-2", "lot-3"]);
    expect(ids(rail)).toEqual([
      "lot-4",
      "lot-5",
      "lot-6",
      "lot-7",
      "lot-8",
      "lot-9",
      "lot-10",
      "lot-11",
    ]);
  });

  it("gives the hang its lots before the rail, and keeps the hanging order", () => {
    const pool = lots(10);
    const { hang, rail } = allocateHomePageLots({
      ...sizes,
      hangLots: [pool[5] as Lot, pool[1] as Lot, pool[2] as Lot],
      hangLimit: 12,
      railLots: pool,
    });
    expect(ids(hang)).toEqual(["lot-5", "lot-1", "lot-2"]);
    expect(ids(rail)).not.toContain("lot-5");
    expect(ids(rail)).toHaveLength(4);
  });

  it("leaves the hang empty, claiming nothing, with fewer than two lots to hang", () => {
    const pool = lots(8);
    const { hang, rail } = allocateHomePageLots({
      ...sizes,
      hangLots: [pool[0] as Lot],
      hangLimit: 12,
      railLots: pool,
    });
    expect(hang).toEqual([]);
    expect(ids(rail)).toContain("lot-0");
  });

  it("hides the rail, and releases its lots, when fewer than the minimum remain", () => {
    const pool = lots(4);
    const { rail } = allocateHomePageLots({
      ...sizes,
      hangLots: pool.slice(0, 2),
      hangLimit: 12,
      railLots: pool,
    });
    expect(rail).toEqual([]);
  });

  it("respects the hang limit", () => {
    const pool = lots(20);
    expect(allocateHomePageLots({ ...sizes, hangLots: pool, hangLimit: 12 }).hang).toHaveLength(12);
  });

  it("is empty when the page has no candidates", () => {
    expect(allocateHomePageLots(sizes)).toEqual({ hang: [], rail: [], notable: [] });
  });
});

describe("homePinnedSaleIds", () => {
  it("orders pinned sales by pin order and skips unpinned ones", () => {
    expect(
      homePinnedSaleIds([
        { id: "c", homePinOrder: 3 },
        { id: "x", homePinOrder: null },
        { id: "a", homePinOrder: 1 },
        { id: "y" },
        { id: "b", homePinOrder: 2 },
      ]),
    ).toEqual(["a", "b", "c"]);
  });
});

describe("notable results in the lot pool", () => {
  const notableSizes = { notableLimit: 8, notableMin: 4, notableRow: 4 };

  it("claims nothing with fewer than four, and never repeats a lot of the rail or hero", () => {
    const pool = lots(8, "n");
    const few = allocateHomePageLots({
      ...sizes,
      ...notableSizes,
      heroLots: pool.slice(0, 5),
      notableLots: pool,
    });
    expect(few.notable).toEqual([]);
    const enough = allocateHomePageLots({
      ...sizes,
      ...notableSizes,
      heroLots: pool.slice(0, 2),
      notableLots: pool,
    });
    expect(ids(enough.notable)).toEqual(["n-2", "n-3", "n-4", "n-5"]);
  });
});

describe("claimedLotIds", () => {
  it("claims the cover's lots and every slot the allocation filled, the notable results too", () => {
    const pool = lots(12);
    const hero = [pool[0] as Lot];
    const placed = allocateHomePageLots({
      ...sizes,
      heroLots: hero,
      hangLots: pool.slice(1, 4),
      hangLimit: 3,
      railLots: pool.slice(4, 8),
      notableLots: pool.slice(8, 12),
      notableLimit: 4,
      notableMin: 4,
      notableRow: 4,
    });
    expect(placed.notable).toHaveLength(4);
    expect([...claimedLotIds(placed, hero)].sort()).toEqual(ids(pool).sort());
  });
});

describe("planComingUpPictureReads", () => {
  const state = { sections: ["comingUp"], comingUpSaleIds: ["a", "b", "c", "d"] };

  it("reads the strip sales only while Coming up shows", () => {
    expect(planComingUpPictureReads({ ...state, sections: ["selling"] }, [])).toEqual([]);
  });

  it("reads at most the section's maximum, and never a sale the page already reads", () => {
    expect(planComingUpPictureReads(state, [])).toEqual(["a", "b", "c", "d"]);
    expect(planComingUpPictureReads(state, new Set(["b"]))).toEqual(["a", "c", "d"]);
    expect(
      planComingUpPictureReads({ ...state, comingUpSaleIds: ["a", "b", "c", "d", "e"] }, []),
    ).toEqual(["a", "b", "c", "d"]);
  });

  it("reads a sale once", () => {
    expect(planComingUpPictureReads({ ...state, comingUpSaleIds: ["a", "a", "b"] }, [])).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("allocateHomePageLots with a pool drawn after the hang", () => {
  it("hands the pool the ids the hero and the hang took, and keeps its lots out of the notable results", () => {
    const pool = lots(14);
    let seen: string[] = [];
    const placed = allocateHomePageLots({
      ...sizes,
      heroLots: [pool[0] as Lot],
      hangLots: pool.slice(1, 4),
      hangLimit: 12,
      railLots: (claimed) => {
        seen = [...claimed].sort();
        return pool.filter((lot) => !claimed.has(lot.id)).slice(0, 4);
      },
    });
    expect(seen).toEqual(["lot-0", "lot-1", "lot-2", "lot-3"]);
    expect(ids(placed.rail)).toEqual(["lot-4", "lot-5", "lot-6", "lot-7"]);
  });
});

describe("lotPoolSaleIds", () => {
  const state = {
    sections: ["bidNow"],
    liveSaleIds: ["l1", "l2", "l3", "l4", "l5"],
    comingUpSaleIds: ["c1", "c2"],
  };

  it("draws the live state from the soonest-closing sales, at most four", () => {
    expect(lotPoolSaleIds(state, [])).toEqual(["l1", "l2", "l3", "l4"]);
  });

  it("draws highlights from the coming sales", () => {
    expect(lotPoolSaleIds({ ...state, sections: ["highlights"] }, [])).toEqual(["c1", "c2"]);
  });

  it("reads nothing in a state without a lots section", () => {
    expect(lotPoolSaleIds({ ...state, sections: ["selling"] }, [])).toEqual([]);
  });

  it("takes a pinned live sale first even when it closes last, inside the four", () => {
    const six = { ...state, liveSaleIds: ["l1", "l2", "l3", "l4", "l5", "l6"] };
    expect(lotPoolSaleIds(six, ["l6"])).toEqual(["l6", "l1", "l2", "l3"]);
  });

  it("orders several pinned live sales by pin order, then the rest as ordered", () => {
    expect(lotPoolSaleIds(state, ["l4", "l2"])).toEqual(["l4", "l2", "l1", "l3"]);
  });

  it("draws highlights pinned-first from the coming sales", () => {
    expect(lotPoolSaleIds({ ...state, sections: ["highlights"] }, ["c2"])).toEqual(["c2", "c1"]);
  });

  it("ignores a pinned sale of the other kind in each pool", () => {
    expect(lotPoolSaleIds({ ...state, sections: ["highlights"] }, ["l3"])).toEqual(["c1", "c2"]);
    expect(lotPoolSaleIds(state, ["c2"])).toEqual(["l1", "l2", "l3", "l4"]);
  });
});

describe("hangIsDrawn", () => {
  it("is drawn for one live sale", () => {
    expect(hangIsDrawn({ state: "live", liveSaleIds: ["a"] }, [], ["a"])).toBe(true);
  });
});

describe("pinnedFirst", () => {
  const ordered = ["a", "b", "c", "d"];

  it("keeps the order when nothing is pinned", () => {
    expect(pinnedFirst(ordered, [])).toEqual(ordered);
  });

  it("ignores pins that are not in the list", () => {
    expect(pinnedFirst(ordered, ["x", "y"])).toEqual(ordered);
  });

  it("puts pins first in pin order, not list order", () => {
    expect(pinnedFirst(ordered, ["c", "a"])).toEqual(["c", "a", "b", "d"]);
  });

  it("places an id repeated in either list once", () => {
    expect(pinnedFirst(["a", "b", "b"], ["b", "b"])).toEqual(["b", "a"]);
  });
});

describe("placedPoolTrace", () => {
  const trace: LotPoolTrace = {
    taken: new Map([
      ["lot-0", { saleId: "s", featuredRank: 1, passedOverForBalance: false }],
      ["lot-1", { saleId: "s", passedOverForBalance: false }],
      ["lot-2", { saleId: "s", featuredRank: 2, passedOverForBalance: false }],
      ["lot-3", { saleId: "s", passedOverForBalance: true }],
    ]),
    leftOut: [{ saleId: "s", lotId: "lot-9", featuredRank: 3, reason: { kind: "notReached" } }],
  };

  it("keeps every reason when the rail shows what the pool took", () => {
    expect(placedPoolTrace(trace, lots(4))).toEqual(trace);
  });

  it("drops the lots the allocation did not place, and reports a dropped featured lot as trimmed", () => {
    const placed = placedPoolTrace(trace, lots(2));
    expect([...placed.taken.keys()]).toEqual(["lot-0", "lot-1"]);
    expect(placed.leftOut).toEqual([
      { saleId: "s", lotId: "lot-9", featuredRank: 3, reason: { kind: "notReached" } },
      { saleId: "s", lotId: "lot-2", featuredRank: 2, reason: { kind: "rowTrim" } },
    ]);
  });
});
