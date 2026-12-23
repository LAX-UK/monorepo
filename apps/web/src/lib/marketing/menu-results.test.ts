import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { type SaleListRow, saleListRow } from "@/lib/sale-list-row";
import type { Sale } from "@auction/types";
import { describe, expect, it } from "vitest";
import { type MenuDepartmentLookup, balanceByDepartment } from "./menu-balance";
import { selectMenuResults } from "./menu-results";

const now = new Date("2026-12-14T12:00:00.000Z");
const D = 24 * 3_600_000;
const at = (ms: number) => new Date(now.getTime() + ms);

const departments: MenuDepartmentLookup = new Map([
  ["c-art", "Paintings"],
  ["c-watch", "Watches & clocks"],
  ["c-coin", "Coins & medals"],
]);

type Final = Extract<NonNullable<SaleListRow["resultsSummary"]>, { state: "final" }>;

function done(
  id: string,
  endedDaysAgo: number,
  over: Partial<Sale> = {},
  summary: Partial<Final> = {},
  lots: SaleListRow["lots"] = [],
): SaleListRow {
  const ended = at(-endedDaysAgo * D);
  return {
    ...saleListRow(
      hangSale({
        id,
        title: id,
        status: "ended",
        startTime: at(-(endedDaysAgo + 3) * D),
        endTime: ended,
        ...over,
      }),
      lots,
    ),
    resultsSummary: {
      state: "final",
      lotCount: 50,
      soldCount: 42,
      currency: "GBP",
      totalWithPremium: "50000.00",
      topLot: { lotId: "top", priceWithPremium: "8750.00" },
      topLots: [],
      soldAtLaxAuctions: false,
      endedAt: ended.toISOString(),
      ...summary,
    },
  };
}
const ids = (r: ReturnType<typeof selectMenuResults>) => r?.tiles.map((t) => t.id);

describe("selectMenuResults", () => {
  it("is null with nothing to show", () => {
    expect(selectMenuResults([], now)).toBeNull();
  });

  it("shows final sales only, newest close first", () => {
    const finalising: SaleListRow = {
      ...done("finalising", 1),
      resultsSummary: { state: "finalising" },
    } as SaleListRow;
    const result = selectMenuResults([done("old", 9), finalising, done("new", 2)], now);
    expect(ids(result)).toEqual(["new", "old"]);
    expect(selectMenuResults([finalising], now)).toBeNull();
  });

  it("leaves out test sales, sales with no lots and sales with no summary", () => {
    const noLots = done("nolots", 3, {}, { lotCount: 0 });
    const noSummary = saleListRow(hangSale({ id: "bare", status: "ended" }), []);
    expect(
      selectMenuResults([done("test", 2, { isTest: true }), noLots, noSummary], now),
    ).toBeNull();
  });

  it("says when the sale ended and its top lot with premium", () => {
    const tile = selectMenuResults([done("a", 4)], now)?.tiles[0];
    expect(tile?.line1).toBe("Ended Thu 10 Dec");
    expect(tile?.line2).toBe("Top lot £8,750");
    expect(tile?.title).toBe("a");
  });

  it("says 'N of M sold' for an ATG-run sale with no LAX price", () => {
    const atg = done("atg", 4, {}, { topLot: null, soldAtLaxAuctions: true });
    expect(selectMenuResults([atg], now)?.tiles[0]?.line2).toBe("42 of 50 sold");
  });

  it("shows no figure line when nothing sold", () => {
    const none = done("none", 4, {}, { topLot: null, soldCount: 0 });
    expect(selectMenuResults([none], now)?.tiles[0]?.line2).toBeNull();
  });

  it("draws at most six tiles", () => {
    const rows = Array.from({ length: 10 }, (_, i) => done(`s${i}`, i + 1));
    expect(selectMenuResults(rows, now)?.tiles).toHaveLength(6);
  });

  it("balances departments: a crowded department gives up places to others, keeping date order", () => {
    const art = (i: number) => done(`art${i}`, i + 1, { categoryIds: ["c-art"] });
    const rows = [0, 1, 2, 3, 4, 5].map(art);
    rows.push(
      done("w", 20, { categoryIds: ["c-watch"] }),
      done("c", 25, { categoryIds: ["c-coin"] }),
    );
    // Two paintings, the watches and coins sales, then the places left over fill by date.
    expect(ids(selectMenuResults(rows, now, departments))).toEqual([
      "art0",
      "art1",
      "art2",
      "art3",
      "w",
      "c",
    ]);
  });

  it("does not count another department's sale older than 60 days", () => {
    const art = (i: number) => done(`art${i}`, i + 1, { categoryIds: ["c-art"] });
    const rows = [0, 1, 2, 3, 4, 5].map(art);
    rows.push(done("w", 90, { categoryIds: ["c-watch"] }));
    // The old watches sale is outside the window: no cap applies, the six newest paintings win.
    expect(ids(selectMenuResults(rows, now, departments))).toEqual([
      "art0",
      "art1",
      "art2",
      "art3",
      "art4",
      "art5",
    ]);
  });
});

describe("selectMenuResults picture", () => {
  const cover: NonNullable<Sale["coverSlotAssets"]> = {
    default: {
      src: "/demo/cover.jpg",
      alt: "",
      focal: { x: 0.3, y: 0.6 },
      width: 1600,
      height: 2000,
      zoom: 1,
      side: "left",
      analysisStatus: "ready",
      colours: null,
      scrim: {},
    },
  };

  it("uses the top lot's picture whole on the mat first", () => {
    const row = done(
      "a",
      3,
      { coverSlotAssets: cover },
      {
        topLots: [
          {
            lotId: "top",
            lotNumber: 7,
            title: "Top",
            images: ["/demo/top.jpg"],
            price: { amountMinor: 875000, currency: "GBP" },
          },
        ],
      },
    );
    expect(selectMenuResults([row], now)?.tiles[0]?.picture).toEqual({
      kind: "work",
      src: "/demo/top.jpg",
    });
  });

  it("then the best sold lot with a picture", () => {
    const lot = hangLot({ id: "l1", saleId: "a", images: ["/demo/lot.jpg"] });
    const row = done("a", 3, { coverSlotAssets: cover }, {}, [lot]);
    expect(selectMenuResults([row], now)?.tiles[0]?.picture).toEqual({
      kind: "work",
      src: "/demo/lot.jpg",
    });
  });

  it("then the sale cover at its focal point", () => {
    const row = done("a", 3, { coverSlotAssets: cover });
    expect(selectMenuResults([row], now)?.tiles[0]?.picture).toEqual({
      kind: "cover",
      src: "/demo/cover.jpg",
      focal: { x: 0.3, y: 0.6 },
    });
  });

  it("then none, which draws the hatch", () => {
    expect(selectMenuResults([done("a", 3)], now)?.tiles[0]?.picture).toEqual({
      kind: "none",
      src: null,
    });
  });
});

describe("balanceByDepartment", () => {
  it("returns nothing when there is no room", () => {
    expect(balanceByDepartment([1, 2], 0, { department: () => "a", inWindow: () => true })).toEqual(
      [],
    );
  });
});
