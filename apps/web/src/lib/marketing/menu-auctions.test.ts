import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { buildDepartments } from "@/lib/home-sections/departments";
import { type SaleListRow, saleListRow } from "@/lib/sale-list-row";
import { DEPARTMENTS } from "@auction/domain";
import type { Category, Sale } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  type MenuDepartmentLookup,
  departmentLookup,
  selectMenuAuctions,
  selectMenuDepartments,
} from "./menu-auctions";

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

  it("never shows results: finished sales, final or finalising, give no tiles", () => {
    expect(selectMenuAuctions([done("old", 9 * D), done("new", 2 * D)], now)).toBeNull();
    const finalising = {
      ...saleListRow(hangSale({ id: "f", status: "ended", endTime: at(-D) }), []),
      resultsSummary: { state: "finalising" as const, pendingLotCount: 3 },
    };
    expect(selectMenuAuctions([finalising], now)).toBeNull();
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
      dept("a5", 5 * D, "c-art"),
      dept("a6", 6 * D, "c-art"),
      dept("w1", 7 * D, "c-watch"),
      dept("c1", 8 * D, "c-coin"),
    ];
    // Eight candidates for six places: without the cap the first six are all Paintings.
    expect(ids(selectMenuAuctions(rows, now, departments))).toEqual([
      "a1",
      "a2",
      "a3",
      "a4",
      "w1",
      "c1",
    ]);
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
    // Seven candidates for six places. With the window, "w" (45 days out) does not count, so the
    // cap is off and Paintings fills all six; without it the cap takes a1, a2, w first and the
    // fill leaves a6 out.
    const rows = [
      ...[1, 2, 3, 4, 5, 6].map((n) => dept(`a${n}`, n * D, "c-art")),
      dept("w", 45 * D, "c-watch"),
    ];
    expect(ids(selectMenuAuctions(rows, now, departments))).toEqual([
      "a1",
      "a2",
      "a3",
      "a4",
      "a5",
      "a6",
    ]);
  });

  it("exempts live sales from the cap", () => {
    const rows = [
      ...[1, 2, 3].map((n) => live(`l${n}`, n * H, { categoryIds: ["c-art"] })),
      dept("a4", D, "c-art"),
      dept("a5", 2 * D, "c-art"),
      dept("a6", 3 * D, "c-art"),
      dept("w", 4 * D, "c-watch"),
    ];
    // Three live Paintings sales stay; three places remain, and the cap holds Paintings to two.
    expect(ids(selectMenuAuctions(rows, now, departments))).toEqual([
      "l1",
      "l2",
      "l3",
      "a4",
      "a5",
      "w",
    ]);
  });
});

describe("selectMenuAuctions room and ATG sales", () => {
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

  it("counts a scheduled room sale whose saleroom has opened before its start as live", () => {
    const row = soon("room", 2 * H, { deliveryMode: "onsite", inRoomNow: true });
    const result = selectMenuAuctions([row, soon("later", D)], now);
    expect(result?.kind).toBe("mixed");
    expect(ids(result)).toEqual(["room", "later"]);
    expect(result?.tiles[0]).toMatchObject({ isLive: true, line1: "In the room now" });
  });

  it("keeps a room sale live past its planned end while lots sell", () => {
    const row = live("room", -H, { deliveryMode: "onsite", inRoomNow: true });
    const late = soon("late", -3 * H, {
      deliveryMode: "onsite",
      inRoomNow: true,
      endTime: at(-H),
    });
    const result = selectMenuAuctions([row, late], now);
    expect(result?.kind).toBe("live");
    expect(ids(result)).toEqual(["room", "late"]);
    expect(result?.tiles.every((t) => t.isLive)).toBe(true);
  });

  it("does not count a past-end room sale that is no longer in the room", () => {
    expect(selectMenuAuctions([soon("gone", -3 * D, { endTime: at(-D) })], now)).toBeNull();
  });

  it("treats ATG bidding closed as over, never live or coming up, and never as a result", () => {
    const finished = atg("fin", { atgBiddingClosed: true, endTime: at(-D) });
    expect(selectMenuAuctions([finished], now)).toBeNull();
    const withResults: SaleListRow = {
      ...finished,
      resultsSummary: done("x", D).resultsSummary ?? null,
    };
    expect(selectMenuAuctions([withResults], now)).toBeNull();
    expect(ids(selectMenuAuctions([withResults, soon("s", D)], now))).toEqual(["s"]);
  });

  it("gives an ATG sale closing now no Live badge and no close line", () => {
    const closing = atg("closing", { endTime: at(-H) });
    expect(selectMenuAuctions([closing], now)).toBeNull();
    const result = selectMenuAuctions([closing, soon("s", D)], now);
    expect(ids(result)).toEqual(["s"]);
    expect(result?.tiles.some((t) => t.isLive || /^Closes/.test(t.line1))).toBe(false);
  });

  it("shows no close line when the close rule has none, never an invented one", () => {
    // An ATG sale that is not ATG-owned (status active, so its phase is not read) past its end:
    // it is live by its status, and the close rule has no line for a past ATG close.
    const row = atg("a", {
      status: "active",
      categoryIds: ["c-art"],
      startTime: at(-3 * D),
      endTime: at(-H),
    });
    const tile = selectMenuAuctions([row], now, departments)?.tiles[0];
    expect(tile?.isLive).toBe(true);
    expect(tile).toMatchObject({ line1: "Paintings · Online", line2: null });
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

  it("gives a fixed opening moment within a week, never a countdown (3 days)", () => {
    expect(line(3 * D + 10 * H)).toMatchObject({
      line1: "Opens Thu 17 Dec, 22:00 GMT",
      line2: "Paintings · Online",
    });
  });

  it("says Opens today with the time when it opens later today (2 hours)", () => {
    expect(line(2 * H)).toMatchObject({
      line1: "Opens today, 14:00 GMT",
      line2: "Paintings · Online",
    });
  });

  it("keeps the same fixed words in the final hour (42 minutes)", () => {
    expect(line(42 * 60_000 + 9_000)?.line1).toBe("Opens today, 12:42 GMT");
  });

  it("never words a time left on any tile", () => {
    const rows = [live("a", 2 * H), live("b", 42 * 60_000), live("c", 3 * D), soon("d", 5 * H)];
    const lines = selectMenuAuctions(rows, now)?.tiles.flatMap((t) => [t.line1, t.line2]) ?? [];
    expect(lines.filter((l) => l && /^(Closes|Opens) in |\bleft$/.test(l))).toEqual([]);
  });

  it("words a live close as a fixed time: today, or the day within a week", () => {
    const today = selectMenuAuctions([live("l", 2 * H + 10 * 60_000)], now)?.tiles[0];
    expect(today?.line1).toBe("Closes today, 14:10 GMT");
    const last = selectMenuAuctions([live("l", 42 * 60_000 + 9_000)], now)?.tiles[0];
    expect(last?.line1).toBe("Closes today, 12:42 GMT");
    const later = selectMenuAuctions([live("l", 5 * D)], now)?.tiles[0];
    expect(later?.line1).toBe("Closes Sat 19 Dec, 12:00 GMT");
  });

  it("keeps the close rule's own words beyond a week", () => {
    expect(selectMenuAuctions([live("l", 9 * D)], now)?.tiles[0]?.line1).toBe(
      "Lots close from Wed 23 Dec, 12:00 GMT",
    );
  });

  it("gives the department and format on a live tile's second line", () => {
    const tile = selectMenuAuctions([live("l", H, { categoryIds: ["c-watch"] })], now, departments)
      ?.tiles[0];
    expect(tile?.line2).toBe("Watches & clocks · Online");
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

const category = (slug: string, over: Partial<Category> = {}): Category => ({
  id: `id-${slug}`,
  name: slug,
  slug,
  description: null,
  archived: false,
  sortOrder: 0,
  parentId: null,
  heroImageKey: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});
const staffPictured = DEPARTMENTS.map((d) =>
  category(d.slug, { heroImageKey: `staff/${d.slug}.jpg` }),
);

describe("departmentLookup", () => {
  it("names categories by the department list, and skips archived and non-department ones", () => {
    const lookup = departmentLookup([
      category("watches-clocks"),
      category("paintings", { archived: true }),
      category("antiques"),
    ]);
    expect([...lookup.values()]).toEqual(["Watches & clocks"]);
  });
});

describe("selectMenuDepartments", () => {
  it("is Home's Departments, in Home's order, cut to six tiles", () => {
    const home = buildDepartments(staffPictured, []);
    const result = selectMenuDepartments(staffPictured, []);
    expect(result?.kind).toBe("departments");
    expect(result?.tiles.map((t) => t.title)).toEqual(home?.slice(0, 6).map((d) => d.name));
    expect(result?.tiles).toHaveLength(6);
  });

  it("puts departments with open lots first, as Home does", () => {
    const openLot = hangLot({
      id: "o",
      status: "active",
      categoryId: "id-coins-medals",
      categoryIds: ["id-coins-medals"],
      images: ["/coin.jpg"],
    });
    const row = saleListRow(hangSale({ id: "s" }), [openLot]);
    const result = selectMenuDepartments(staffPictured, [row]);
    expect(result?.tiles[0]?.title).toBe("Coins & medals");
  });

  it("links each tile to its department page and shows the name only, with no invented count", () => {
    const tile = selectMenuDepartments(staffPictured, [])?.tiles[0];
    expect(tile).toMatchObject({
      id: "id-paintings",
      href: "/departments/paintings",
      title: "Paintings",
      isLive: false,
      line1: "",
      line2: null,
    });
  });

  it("uses staff's picture to fill the frame, else a lot's photograph whole on the mat", () => {
    const categories = [
      category("paintings", { heroImageKey: "staff/paintings.jpg" }),
      category("fine-prints"),
      category("photography"),
    ];
    const lot = hangLot({
      id: "p",
      status: "ended",
      categoryId: "id-fine-prints",
      categoryIds: ["id-fine-prints"],
      images: ["/print.jpg"],
    });
    const rows = [saleListRow(hangSale({ id: "s" }), [lot])];
    expect(buildDepartments(categories, [lot])).toBeNull();
    const more = [...categories, category("sculpture", { heroImageKey: "staff/s.jpg" })];
    const tiles = selectMenuDepartments(more, rows)?.tiles;
    expect(tiles?.map((t) => [t.title, t.picture.kind])).toEqual([
      ["Paintings", "cover"],
      ["Sculpture", "cover"],
      ["Fine prints", "work"],
    ]);
  });

  it("leaves out lots of test sales", () => {
    const lot = hangLot({
      id: "p",
      status: "ended",
      categoryId: "id-fine-prints",
      categoryIds: ["id-fine-prints"],
      images: ["/print.jpg"],
    });
    const rows = [saleListRow(hangSale({ id: "t", isTest: true }), [lot])];
    const categories = [
      category("paintings", { heroImageKey: "a.jpg" }),
      category("fine-prints"),
      category("sculpture", { heroImageKey: "b.jpg" }),
      category("coins-medals", { heroImageKey: "c.jpg" }),
    ];
    expect(selectMenuDepartments(categories, rows)?.tiles.map((t) => t.title)).not.toContain(
      "Fine prints",
    );
  });

  it("is null when Home would not show the section (no pictures)", () => {
    expect(
      selectMenuDepartments(
        DEPARTMENTS.map((d) => category(d.slug)),
        [],
      ),
    ).toBeNull();
    expect(selectMenuDepartments([], [])).toBeNull();
  });
});
