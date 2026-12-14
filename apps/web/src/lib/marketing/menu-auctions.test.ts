import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { type SaleListRow, saleListRow } from "@/lib/sale-list-row";
import type { Sale } from "@auction/types";
import { describe, expect, it } from "vitest";
import { type MenuDepartmentLookup, selectMenuAuctions } from "./menu-auctions";

const now = new Date("2026-12-14T12:00:00.000Z");
const H = 3_600_000;
const D = 24 * H;
const at = (ms: number) => new Date(now.getTime() + ms);

const departments: MenuDepartmentLookup = new Map([
  ["c-art", "Paintings"],
  ["c-watch", "Watches & clocks"],
  ["c-coin", "Coins & medals"],
]);

const live = (id: string, endsIn: number, over: Partial<Sale> = {}) =>
  saleListRow(
    hangSale({ id, title: id, status: "active", startTime: at(-D), endTime: at(endsIn), ...over }),
    [],
  );
const soon = (id: string, startsIn: number, over: Partial<Sale> = {}) =>
  saleListRow(
    hangSale({
      id,
      title: id,
      status: "scheduled",
      startTime: at(startsIn),
      endTime: at(startsIn + 2 * D),
      ...over,
    }),
    [],
  );
const done = (
  id: string,
  endedAgo: number,
  over: Partial<Sale> = {},
  soldCount = 40,
): SaleListRow => ({
  ...saleListRow(
    hangSale({
      id,
      title: id,
      status: "ended",
      startTime: at(-endedAgo - 2 * D),
      endTime: at(-endedAgo),
      ...over,
    }),
    [],
  ),
  resultsSummary: {
    state: "final" as const,
    lotCount: 50,
    soldCount,
    currency: "GBP",
    totalWithPremium: "50000.00",
    topLot: { lotId: "l1", priceWithPremium: "8750.00" },
    topLots: [],
    soldAtLaxAuctions: true,
    endedAt: at(-endedAgo).toISOString(),
  },
});
const ids = (rows: ReturnType<typeof selectMenuAuctions>) => rows?.tiles.map((t) => t.id);

describe("selectMenuAuctions order", () => {
  it("shows live sales only, soonest close first", () => {
    const result = selectMenuAuctions([live("b", 5 * H), live("a", 2 * H)], now);
    expect(result?.kind).toBe("live");
    expect(ids(result)).toEqual(["a", "b"]);
    expect(result?.tiles.every((t) => t.isLive)).toBe(true);
  });

  it("counts a scheduled sale whose start has passed as live, and a room sale as live", () => {
    const started = soon("started", -H, { endTime: at(3 * H) });
    const room = live("room", 4 * H, { deliveryMode: "onsite", inRoomNow: true });
    const result = selectMenuAuctions([room, started], now);
    expect(ids(result)).toEqual(["started", "room"]);
    expect(result?.tiles[1]?.line1).toBe("In the room now");
  });

  it("puts live first, then coming up soonest start first", () => {
    const result = selectMenuAuctions(
      [soon("later", 5 * D), soon("next", 2 * D), live("l", H)],
      now,
    );
    expect(result?.kind).toBe("mixed");
    expect(ids(result)).toEqual(["l", "next", "later"]);
    expect(result?.tiles.map((t) => t.isLive)).toEqual([true, false, false]);
  });

  it("shows coming up only", () => {
    const result = selectMenuAuctions([soon("b", 3 * D), soon("a", D)], now);
    expect(result?.kind).toBe("coming-up");
    expect(ids(result)).toEqual(["a", "b"]);
  });

  it("falls back to recent results, latest first, only when nothing is live or coming up", () => {
    const result = selectMenuAuctions([done("old", 9 * D), done("new", 2 * D)], now);
    expect(result?.kind).toBe("results");
    expect(ids(result)).toEqual(["new", "old"]);
    expect(result?.tiles[0]).toMatchObject({ line1: "Ended Sat 12 Dec", line2: "Top lot £8,750" });
  });

  it("leaves finalising sales out of the results", () => {
    const finalising = {
      ...saleListRow(hangSale({ id: "f", status: "ended", endTime: at(-D) }), []),
      resultsSummary: { state: "finalising" as const, pendingLotCount: 3 },
    };
    expect(selectMenuAuctions([finalising], now)).toBeNull();
  });

  it("does not use results when something is coming up", () => {
    expect(ids(selectMenuAuctions([soon("s", D), done("r", D)], now))).toEqual(["s"]);
  });

  it("returns null when there is nothing", () => {
    expect(selectMenuAuctions([], now)).toBeNull();
    expect(selectMenuAuctions([saleListRow(hangSale({ status: "draft" }), [])], now)).toBeNull();
    expect(
      selectMenuAuctions([saleListRow(hangSale({ status: "cancelled" }), [])], now),
    ).toBeNull();
  });

  it("draws at most six tiles and never drops a live sale", () => {
    const rows = [
      ...[1, 2, 3].map((n) => live(`l${n}`, n * H)),
      ...[1, 2, 3, 4, 5].map((n) => soon(`s${n}`, n * D)),
    ];
    expect(ids(selectMenuAuctions(rows, now))).toEqual(["l1", "l2", "l3", "s1", "s2", "s3"]);
    const many = [1, 2, 3, 4, 5, 6, 7].map((n) => live(`l${n}`, n * H));
    expect(selectMenuAuctions(many, now)?.tiles).toHaveLength(6);
  });
});

describe("selectMenuAuctions visibility", () => {
  it("hides test sales in every state", () => {
    const rows = [
      live("t1", H, { isTest: true }),
      soon("t2", D, { isTest: true }),
      done("t3", D, { isTest: true }),
    ];
    expect(selectMenuAuctions(rows, now)).toBeNull();
    expect(ids(selectMenuAuctions([...rows, soon("ok", 2 * D)], now))).toEqual(["ok"]);
  });

  it("treats a public ATG sale like any other, and hides a private test one", () => {
    const atg = (id: string, over: Partial<Sale>) =>
      saleListRow(
        hangSale({
          id,
          title: id,
          status: "draft",
          sellingPlatform: "atg",
          atgDistribution: "public_marketplace",
          atgAuctionState: "live",
          startTime: at(-D),
          endTime: at(2 * D),
          ...over,
        }),
        [],
      );
    const result = selectMenuAuctions(
      [
        atg("atg-live", {}),
        atg("atg-soon", { startTime: at(3 * D), endTime: at(5 * D) }),
        atg("priv", { atgDistribution: "private_test" }),
      ],
      now,
    );
    expect(ids(result)).toEqual(["atg-live", "atg-soon"]);
    expect(result?.tiles[0]?.isLive).toBe(true);
    expect(result?.tiles[0]?.line1).toMatch(/^Lots close from /);
  });
});

describe("selectMenuAuctions department balance", () => {
  const dept = (id: string, startsIn: number, category: string) =>
    soon(id, startsIn, { categoryIds: [category] });

  it("takes two per department while another department has a candidate in 30 days", () => {
    const rows = [
      dept("a1", 1 * D, "c-art"),
      dept("a2", 2 * D, "c-art"),
      dept("a3", 3 * D, "c-art"),
      dept("a4", 4 * D, "c-art"),
      dept("w1", 5 * D, "c-watch"),
      dept("c1", 6 * D, "c-coin"),
    ];
    expect(ids(selectMenuAuctions(rows, now, departments))).toEqual(
      ["a1", "a2", "w1", "c1", "a3", "a4"].sort(
        (x, y) => rows.findIndex((r) => r.sale.id === x) - rows.findIndex((r) => r.sale.id === y),
      ),
    );
    const few = selectMenuAuctions(
      [...rows.slice(0, 4), dept("w1", 5 * D, "c-watch")],
      now,
      departments,
    );
    expect(ids(few)).toEqual(["a1", "a2", "w1", "a3", "a4"].sort());
  });

  it("takes two per department first, then fills the rest by date", () => {
    const rows = [
      ...[1, 2, 3].map((n) => dept(`a${n}`, n * D, "c-art")),
      ...[4, 5].map((n) => dept(`w${n}`, n * D, "c-watch")),
      ...[6, 7].map((n) => dept(`c${n}`, n * D, "c-coin")),
    ];
    expect(ids(selectMenuAuctions(rows, now, departments))).toEqual([
      "a1",
      "a2",
      "w4",
      "w5",
      "c6",
      "c7",
    ]);
  });

  it("does not cap when no other department has a candidate", () => {
    const rows = [1, 2, 3, 4].map((n) => dept(`a${n}`, n * D, "c-art"));
    expect(ids(selectMenuAuctions(rows, now, departments))).toEqual(["a1", "a2", "a3", "a4"]);
  });

  it("ignores another department's candidate beyond 30 days", () => {
    const rows = [
      ...[1, 2, 3].map((n) => dept(`a${n}`, n * D, "c-art")),
      dept("w", 45 * D, "c-watch"),
    ];
    expect(ids(selectMenuAuctions(rows, now, departments))).toEqual(["a1", "a2", "a3", "w"]);
  });

  it("exempts live sales from the cap", () => {
    const rows = [
      ...[1, 2, 3].map((n) => live(`l${n}`, n * H, { categoryIds: ["c-art"] })),
      dept("a4", D, "c-art"),
      dept("a5", 2 * D, "c-art"),
      dept("w", 3 * D, "c-watch"),
    ];
    expect(ids(selectMenuAuctions(rows, now, departments))).toEqual([
      "l1",
      "l2",
      "l3",
      "a4",
      "a5",
      "w",
    ]);
  });

  it("applies the cap to results too", () => {
    const rows = [
      ...[1, 2, 3, 4].map((n) => done(`a${n}`, n * D, { categoryIds: ["c-art"] })),
      done("w", 5 * D, { categoryIds: ["c-watch"] }),
    ];
    expect(ids(selectMenuAuctions(rows, now, departments))).toEqual(
      ["a1", "a2", "w", "a3", "a4"].sort(
        (x, y) => rows.findIndex((r) => r.sale.id === x) - rows.findIndex((r) => r.sale.id === y),
      ),
    );
  });
});

describe("selectMenuAuctions line text", () => {
  const line = (startsIn: number, over: Partial<Sale> = {}) =>
    selectMenuAuctions([soon("s", startsIn, { categoryIds: ["c-art"], ...over })], now, departments)
      ?.tiles[0];

  it("gives a date and department beyond 7 days (8 days)", () => {
    expect(line(8 * D)).toMatchObject({
      line1: "Tue 22 Dec, 12:00 GMT",
      line2: "Paintings · Online",
    });
  });

  it("names the year and moves the time to line 2 when it is not this year", () => {
    expect(line(30 * D)).toMatchObject({
      line1: "Wed 13 Jan 2027",
      line2: "12:00 GMT · Paintings",
    });
  });

  it("says Opens in days and hours within a week (3 days)", () => {
    expect(line(3 * D + 10 * H)).toMatchObject({
      line1: "Thu 17 Dec, 22:00 GMT",
      line2: "Opens in 3 days 10 hours",
    });
  });

  it("says Opens in hours within a day (2 hours)", () => {
    expect(line(2 * H)).toMatchObject({ line2: "Opens in 2 hours" });
  });

  it("says Opens in minutes and seconds in the final hour (42 minutes)", () => {
    expect(line(42 * 60_000 + 9_000)?.line2).toBe("Opens in 42:09");
  });

  it("words a live close line server-side", () => {
    const two = selectMenuAuctions([live("l", 2 * H + 10 * 60_000)], now)?.tiles[0];
    expect(two?.line1).toBe("Closes in 2 hours 10 minutes");
    const last = selectMenuAuctions([live("l", 42 * 60_000 + 9_000)], now)?.tiles[0];
    expect(last?.line1).toBe("Closes in 42 minutes 9 seconds");
  });

  it("gives the department and format on a live tile's second line", () => {
    const tile = selectMenuAuctions([live("l", H, { categoryIds: ["c-watch"] })], now, departments)
      ?.tiles[0];
    expect(tile?.line2).toBe("Watches & clocks · Online");
  });

  it("shows the sold count when the sale has no top lot price", () => {
    const row = done("r", D, {}, 42);
    const noPrice: SaleListRow =
      row.resultsSummary?.state === "final"
        ? { ...row, resultsSummary: { ...row.resultsSummary, topLot: null } }
        : row;
    expect(selectMenuAuctions([noPrice], now)?.tiles[0]?.line2).toBe("42 of 50 sold");
  });
});

describe("selectMenuAuctions picture", () => {
  const asset = (src: string) => ({
    src,
    alt: "",
    width: 800,
    height: 1000,
    focal: { x: 0.3, y: 0.6 },
  });

  it("uses the sale cover with its focal point, preferring the phone slot", () => {
    const row = soon("s", D, {
      coverSlotAssets: { default: asset("/c/default.jpg"), phone: asset("/c/phone.jpg") },
    } as Partial<Sale>);
    expect(selectMenuAuctions([row], now)?.tiles[0]?.picture).toEqual({
      kind: "cover",
      src: "/c/phone.jpg",
      focal: { x: 0.3, y: 0.6 },
    });
  });

  it("falls back to the lead lot on the mat, then to none", () => {
    const withLot = saleListRow(
      hangSale({ id: "s", status: "scheduled", startTime: at(D), endTime: at(3 * D) }),
      [hangLot({ saleId: "s" })],
    );
    expect(selectMenuAuctions([withLot], now)?.tiles[0]?.picture).toMatchObject({ kind: "work" });
    expect(selectMenuAuctions([soon("s", D)], now)?.tiles[0]?.picture).toEqual({
      kind: "none",
      src: null,
    });
  });

  it("builds the sale's href and title", () => {
    const tile = selectMenuAuctions([soon("s", D, { title: "Old Masters" })], now)?.tiles[0];
    expect(tile?.title).toBe("Old Masters");
    expect(tile?.href).toMatch(/^\/sales\//);
  });
});
