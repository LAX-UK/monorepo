import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { lotIdsOf } from "@/lib/home-sections/sale-picture";
import { type SaleListRow, saleListRow } from "@/lib/sale-list-row";
import { DEPARTMENTS } from "@auction/domain";
import type { Category, Lot, Sale } from "@auction/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const fetchHomeSales =
  vi.fn<(q: { status?: string; statuses?: string[] }) => Promise<SaleListRow[]>>();
const fetchHomeLots = vi.fn<(q: { saleId?: string; sort?: string }) => Promise<Lot[]>>();
vi.mock("@/components/sections/home/home-fetchers", () => ({
  fetchHomeSales: (q: { status?: string; statuses?: string[] }) => fetchHomeSales(q),
  fetchHomeLots: (q: { saleId?: string; sort?: string }) => fetchHomeLots(q),
  fetchHomeSellingStaffImage: async () => null,
}));
let categories: Category[] = [];
vi.mock("@/components/sections/home/get-home-extras", () => ({
  getHomeExtras: async () => ({ categories, artists: [], press: [], treatments: {} }),
}));
/** The lots the cover credits: the first lot of the lead sale, set by the scenario. */
let coverLots: Lot[] = [];
vi.mock("@/components/sections/home/get-home-cover", () => ({
  getHomeCover: async () => ({ lots: coverLots }),
  neutralHomeCover: () => ({ lots: [] }),
}));
vi.mock("@/lib/data/artist-names.server", () => ({ cachedResolveArtistNames: async () => ({}) }));
vi.mock("@/lib/data/http/session.server", () => ({ getServerSessionUser: async () => null }));
vi.mock("@/lib/data/http/watchlist.server", () => ({
  getServerWatchedLotIdSet: async () => new Set<string>(),
}));

import { getHomeData } from "./get-home-data";

const category = (slug: string, hero: string | null = null): Category => ({
  id: `id-${slug}`,
  name: slug,
  slug,
  description: null,
  archived: false,
  sortOrder: 0,
  parentId: null,
  heroImageKey: hero,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const endedSale = (
  id: string,
  endTime: string,
  soldCount: number,
  lotCount: number,
): SaleListRow => ({
  ...saleListRow(
    hangSale({
      id,
      title: id,
      status: "ended",
      startTime: new Date("2026-01-01"),
      endTime: new Date(endTime),
    }),
    [],
    lotCount,
  ),
  resultsSummary: {
    state: "final",
    lotCount,
    soldCount,
    currency: "GBP",
    totalWithPremium: "100000.00",
    topLot: null,
    topLots: [],
    soldAtLaxAuctions: false,
    endedAt: endTime,
  },
});

/** A sold, photographed lot; `slugs` are its categories in order, the primary first. */
const soldLot = (id: string, saleId: string, price: number, slugs: string[]): Lot =>
  hangLot({
    id,
    saleId,
    status: "ended",
    hasWinner: true,
    currentPrice: String(price),
    images: [`/${id}.jpg`],
    categoryId: `id-${slugs[0]}`,
    categoryIds: slugs.map((slug) => `id-${slug}`),
  });

/** `count` sold lots of one department, dearest first from `top`; paintings each have their own primary category too. */
const department = (saleId: string, slug: string, count: number, top: number): Lot[] =>
  Array.from({ length: count }, (_, i) =>
    soldLot(
      `${saleId}-${slug}-${i}`,
      saleId,
      top - i * 50,
      slug === "paintings" ? [`style-${i}`, "paintings"] : [slug],
    ),
  );

describe("getHomeData between seasons", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-24T12:00:00.000Z"));
    // Only paintings, sculpture and photography have a staff picture, so any other tile depends
    // on a lot the page read.
    categories = [
      ...DEPARTMENTS.map((d) =>
        category(
          d.slug,
          ["paintings", "sculpture", "photography"].includes(d.slug) ? `/${d.slug}.jpg` : null,
        ),
      ),
      category("oil-on-canvas"),
    ];
    // Newest first. The hang takes the last two sales; the winter sale is read only for the year.
    const rows = [
      endedSale("autumn", "2026-07-20T18:00:00.000Z", 40, 180),
      endedSale("spring", "2026-03-20T18:00:00.000Z", 30, 100),
      endedSale("winter", "2026-01-20T18:00:00.000Z", 10, 60),
    ];
    const lots: Record<string, Lot[]> = {
      autumn: [
        ...department("autumn", "watches-clocks", 10, 40000),
        ...department("autumn", "sculpture", 10, 30000),
      ],
      spring: [
        ...department("spring", "paintings", 6, 20000),
        ...department("spring", "photography", 10, 8000),
      ],
      winter: [
        ...department("winter", "paintings", 5, 95000),
        ...department("winter", "drawings", 3, 70000),
        ...department("winter", "motor-cars", 3, 65000),
      ],
    };
    fetchHomeSales.mockReset().mockImplementation(async (q) => (q.status === "ended" ? rows : []));
    fetchHomeLots.mockReset().mockImplementation(async (q) => lots[q.saleId ?? ""] ?? []);
  });
  afterEach(() => vi.useRealTimers());

  it("reads every ended sale dearest first, so a big sale's top prices are on the page", async () => {
    await getHomeData();
    expect(fetchHomeLots.mock.calls.map(([q]) => [q.saleId, q.sort])).toEqual(
      expect.arrayContaining([
        ["autumn", "hammerDesc"],
        ["spring", "hammerDesc"],
        ["winter", "hammerDesc"],
      ]),
    );
  });

  it("shows eight notable lots and repeats no lot", async () => {
    const { sections, hang } = await getHomeData();
    const notable = sections.notableResults?.lots.map((lot) => lot.id) ?? [];
    expect(notable).toHaveLength(8);
    const hung = hang?.works.map((work) => work.lotId) ?? [];
    expect(new Set([...notable, ...hung]).size).toBe(notable.length + hung.length);
  });

  it("allows two paintings, even in two categories each, while other departments have results", async () => {
    const { sections } = await getHomeData();
    const notable = sections.notableResults?.lots.map((lot) => lot.id) ?? [];
    // Five winter paintings out-price everything else, yet only two show.
    expect(notable.filter((id) => id.includes("-paintings-"))).toHaveLength(2);
  });

  it("shows no department that only a sale read for the notable results has a picture for", async () => {
    const { sections } = await getHomeData();
    const names = sections.departments?.map((d) => d.name) ?? [];
    expect(names).toEqual(expect.arrayContaining(["Paintings", "Sculpture", "Photography"]));
    expect(names).not.toContain("Drawings");
    expect(names).not.toContain("Motor cars");
  });
});

describe("getHomeData recent results", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00.000Z"));
    categories = DEPARTMENTS.map((d) => category(d.slug));
    const rows = [
      endedSale("autumn", "2026-11-20T18:00:00.000Z", 40, 40),
      endedSale("summer", "2026-07-20T18:00:00.000Z", 20, 30),
    ];
    const lots: Record<string, Lot[]> = {
      autumn: [
        ...department("autumn", "paintings", 14, 40000),
        ...department("autumn", "sculpture", 14, 30000),
      ],
      summer: [
        ...department("summer", "drawings", 10, 90000),
        ...department("summer", "photography", 10, 8000),
      ],
    };
    fetchHomeSales.mockReset().mockImplementation(async (q) => (q.status === "ended" ? rows : []));
    fetchHomeLots.mockReset().mockImplementation(async (q) => lots[q.saleId ?? ""] ?? []);
    coverLots = lots.autumn?.slice(0, 1) ?? [];
  });
  afterEach(() => vi.useRealTimers());

  it("shows the year's notable results after the sale's top lots, repeating no lot", async () => {
    const data = await getHomeData();
    expect(data.homeState.state).toBe("recentResults");
    const { sections } = data.homeState;
    expect(sections.indexOf("notableResults")).toBe(sections.indexOf("topLotsOfSale") + 1);
    const notable = data.sections.notableResults?.lots.map((lot) => lot.id) ?? [];
    expect(notable.length).toBeGreaterThanOrEqual(4);
    const elsewhere = [
      ...(data.hang?.works.map((work) => work.lotId) ?? []),
      ...(data.sections.topLotsOfSale?.lots.map((lot) => lot.id) ?? []),
      ...coverLots.map((lot) => lot.id),
    ];
    expect(elsewhere.length).toBeGreaterThan(0);
    expect(notable.filter((id) => elsewhere.includes(id))).toEqual([]);
  });

  it("draws the notable results from the other sales in the band, never the cover's own", async () => {
    const { sections } = await getHomeData();
    const notable = sections.notableResults?.lots.map((lot) => lot.id) ?? [];
    expect(notable.length).toBeGreaterThanOrEqual(4);
    expect(notable.some((id) => id.startsWith("autumn-"))).toBe(false);
  });

  it("removes the notable results when the cover's sale is the only one in the band", async () => {
    const rows = [endedSale("autumn", "2026-11-20T18:00:00.000Z", 40, 40)];
    fetchHomeSales.mockReset().mockImplementation(async (q) => (q.status === "ended" ? rows : []));
    const data = await getHomeData();
    expect(data.homeState.state).toBe("recentResults");
    expect(data.sections.notableResults).toBeUndefined();
  });

  it("calls the hang under the cover's own sale Sold in this sale", async () => {
    const data = await getHomeData();
    expect(data.hang?.title).toBe("Sold in this sale");
  });
});

const liveRow = (id: string, closes: string, lotCount: number, over: Partial<Sale> = {}) =>
  saleListRow(
    hangSale({
      id,
      title: id,
      status: "active",
      startTime: new Date("2026-11-23T12:00:00.000Z"),
      endTime: new Date(closes),
      ...over,
    }),
    [],
    lotCount,
  );

const comingRow = (id: string, opens: string, lotCount: number) =>
  saleListRow(
    hangSale({
      id,
      title: id,
      status: "scheduled",
      startTime: new Date(opens),
      endTime: new Date(new Date(opens).getTime() + 86_400_000),
    }),
    [],
    lotCount,
  );

/** `count` open lots with photographs; `slug` names their department. */
const openLots = (saleId: string, count: number, slug = "paintings"): Lot[] =>
  Array.from({ length: count }, (_, i) =>
    hangLot({
      id: `${saleId}-${i}`,
      saleId,
      status: "active",
      lotNumber: i + 1,
      images: [`/${saleId}-${i}.jpg`],
      categoryId: `id-${slug}`,
      categoryIds: [`id-${slug}`],
    }),
  );

/** The scenarios of the lots section: what the cover, the hang and the section take. */
describe("getHomeData lots section", () => {
  const pageIds = (data: Awaited<ReturnType<typeof getHomeData>>) => ({
    hang: data.hang?.works.map((work) => work.lotId) ?? [],
    section: (data.sections.bidNow ?? data.sections.highlights)?.lots.map((lot) => lot.id) ?? [],
    pictures: lotIdsOf((data.sections.comingUp?.rows ?? []).map((row) => row.picture)),
  });
  const expectEachLotOnce = (data: Awaited<ReturnType<typeof getHomeData>>) => {
    const { hang, section, pictures } = pageIds(data);
    const all = [...coverLots.map((lot) => lot.id), ...hang, ...section, ...pictures];
    expect(new Set(all).size).toBe(all.length);
  };
  const serve = (rows: SaleListRow[], lots: Record<string, Lot[]>) => {
    fetchHomeSales.mockReset().mockImplementation(async (q) => (q.status === "ended" ? [] : rows));
    fetchHomeLots.mockReset().mockImplementation(async (q) => lots[q.saleId ?? ""] ?? []);
    coverLots = (rows[0] ? (lots[rows[0].sale.id] ?? []) : []).slice(0, 1);
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-24T12:00:00.000Z"));
    categories = DEPARTMENTS.map((d) => category(d.slug));
  });
  afterEach(() => {
    vi.useRealTimers();
    coverLots = [];
  });

  it("two live sales (6 and 7 lots), three coming: no hang, one Also live row, eight lots from both, a lead-lot picture on each coming row", async () => {
    serve(
      [
        liveRow("lead", "2026-11-25T12:00:00.000Z", 6),
        liveRow("other", "2026-11-26T12:00:00.000Z", 7),
        comingRow("n1", "2026-12-24T10:00:00.000Z", 6),
        comingRow("n2", "2027-01-25T10:00:00.000Z", 7),
        comingRow("n3", "2027-02-25T10:00:00.000Z", 8),
      ],
      {
        lead: openLots("lead", 6),
        other: openLots("other", 7),
        n1: openLots("n1", 6),
        n2: openLots("n2", 7),
        n3: openLots("n3", 8),
      },
    );
    const data = await getHomeData();
    // The cover leads with the soonest close, so the other sale is the one row.
    expect(data.alsoLive?.rows.map((row) => row.id)).toEqual(["other"]);
    expect(data.hang).toBeNull();
    const { section } = pageIds(data);
    expect(section).toHaveLength(8);
    expect(section.filter((id) => id.startsWith("lead"))).toHaveLength(4);
    expect(section.filter((id) => id.startsWith("other"))).toHaveLength(4);
    expect(section).not.toContain("lead-0");
    expect(data.sections.bidNow?.seeAll).toEqual({
      href: "/sales?tab=live",
      label: "All live lots (13)",
    });
    // The coming sales are untouched: each row keeps a lead-lot picture.
    const rows = data.sections.comingUp?.rows ?? [];
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.picture.kind === "lot")).toBe(true);
    expectEachLotOnce(data);
  });

  it("an Also live lead-lot picture is not repeated as a department tile", async () => {
    // The other sale has no cover and five lots in one department: the section takes four of
    // them, so the row's picture is the fifth, which that department's tile would pick next.
    const slugs = DEPARTMENTS.map((d) => d.slug)
      .filter((slug) => slug !== "sculpture")
      .slice(0, 5);
    const lead = slugs.flatMap((slug, di) =>
      openLots("lead", 6, slug).map((lot) => ({ ...lot, id: `lead-${di}-${lot.lotNumber}` })),
    );
    serve(
      [
        liveRow("lead", "2026-11-25T12:00:00.000Z", 30),
        liveRow("other", "2026-11-26T12:00:00.000Z", 5),
      ],
      { lead, other: openLots("other", 5, "sculpture") },
    );
    const data = await getHomeData();
    const picture = data.alsoLive?.rows[0]?.picture;
    if (picture?.kind !== "lot") throw new Error("expected a lead-lot picture");
    const tiles = data.sections.departments ?? [];
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.map((tile) => tile.imageUrl)).not.toContain(picture.src);
    expectEachLotOnce(data);
  });

  it("three live sales of forty lots: eight lots across the three, soonest close first", async () => {
    serve(
      [
        liveRow("a", "2026-11-25T12:00:00.000Z", 40),
        liveRow("b", "2026-11-26T12:00:00.000Z", 40),
        liveRow("c", "2026-11-27T12:00:00.000Z", 40),
      ],
      { a: openLots("a", 40), b: openLots("b", 40), c: openLots("c", 40) },
    );
    const data = await getHomeData();
    const { section } = pageIds(data);
    expect(section).toHaveLength(8);
    expect(new Set(section.map((id) => id.split("-")[0]))).toEqual(new Set(["a", "b", "c"]));
    expect(section[0]?.startsWith("a")).toBe(true);
    expect(data.sections.bidNow?.seeAll?.label).toBe("All live lots (120)");
    // The cover leads with "a"; the rows are the other two, and hold no lots of their own.
    expect(data.alsoLive?.rows.map((row) => row.id)).toEqual(["b", "c"]);
    expect(data.alsoLive?.allLive).toBeNull();
    expect(data.hang).toBeNull();
    expectEachLotOnce(data);
  });

  it("four live sales: the cover, two rows, and the heading links to all four", async () => {
    serve(
      ["a", "b", "c", "d"].map((id, i) => liveRow(id, `2026-11-${25 + i}T12:00:00.000Z`, 20)),
      { a: openLots("a", 20), b: openLots("b", 20), c: openLots("c", 20), d: openLots("d", 20) },
    );
    const data = await getHomeData();
    expect(data.alsoLive?.rows.map((row) => row.id)).toEqual(["b", "c"]);
    expect(data.alsoLive?.allLive?.label).toBe("All live sales (4)");
    expectEachLotOnce(data);
  });

  it("one ATG-run sale of 200 lots: the hang takes twelve, then eight more", async () => {
    // An ATG-run sale is a LAX draft; its lots reach the page shown as open and tagged live.
    const atgLots = openLots("atg", 100).map((lot) => ({
      ...lot,
      atgSaleState: "live" as const,
    }));
    serve(
      [
        liveRow("atg", "2026-11-25T12:00:00.000Z", 200, {
          status: "draft",
          sellingPlatform: "atg",
          atgDistribution: "public_marketplace",
        }),
      ],
      { atg: atgLots },
    );
    const data = await getHomeData();
    expect(data.homeState.state).toBe("live");
    const { hang, section } = pageIds(data);
    expect(hang).toHaveLength(12);
    expect(section).toHaveLength(8);
    // Bidding is on LAX Auctions: the cards carry no ticking clock.
    expect(
      data.sections.bidNow?.lots.every((lot) => lot.atgSaleState === "live" && !lot.watchable),
    ).toBe(true);
    expectEachLotOnce(data);
  });

  it("a live room sale beside an online one: its lots read as in the room, with no clock", async () => {
    serve(
      [
        liveRow("web", "2026-11-25T12:00:00.000Z", 10),
        liveRow("room", "2026-11-26T12:00:00.000Z", 10, { deliveryMode: "onsite" }),
      ],
      { web: openLots("web", 10), room: openLots("room", 10) },
    );
    const data = await getHomeData();
    const lots = data.sections.bidNow?.lots ?? [];
    const room = lots.filter((lot) => lot.id.startsWith("room"));
    const web = lots.filter((lot) => lot.id.startsWith("web"));
    expect(room.length).toBeGreaterThan(0);
    expect(room.every((lot) => lot.inRoomOnly === true)).toBe(true);
    expect(room.every((lot) => lot.line.time === "none")).toBe(true);
    expect(web.length).toBeGreaterThan(0);
    expect(web.every((lot) => lot.inRoomOnly === undefined)).toBe(true);
  });

  it("one live sale of six lots: the cover and the hang take them, so the section is removed", async () => {
    serve([liveRow("only", "2026-11-25T12:00:00.000Z", 6)], { only: openLots("only", 6) });
    const data = await getHomeData();
    const { hang } = pageIds(data);
    expect(hang).toHaveLength(5);
    expect(data.sections.bidNow).toBeUndefined();
  });

  it("one live sale of three lots with nothing coming: the section is removed", async () => {
    serve([liveRow("tiny", "2026-11-25T12:00:00.000Z", 3)], { tiny: openLots("tiny", 3) });
    const data = await getHomeData();
    expect(pageIds(data).hang).toHaveLength(2);
    expect(data.sections.bidNow).toBeUndefined();
    expect(data.sections.comingUp).toBeUndefined();
  });

  it("a pinned live sale that closes last takes the first turn in Bid now", async () => {
    const pinned = liveRow("c", "2026-11-28T12:00:00.000Z", 6);
    serve(
      [
        liveRow("a", "2026-11-25T12:00:00.000Z", 6),
        liveRow("b", "2026-11-26T12:00:00.000Z", 6),
        { ...pinned, sale: { ...pinned.sale, homePinOrder: 1 } },
      ],
      { a: openLots("a", 6), b: openLots("b", 6), c: openLots("c", 6) },
    );
    const data = await getHomeData();
    expect(pageIds(data).section[0]).toMatch(/^c-/);
  });

  it("two coming sales of six lots: no hang, eight highlights from both, opening soonest first", async () => {
    serve(
      [
        comingRow("x", "2026-12-24T10:00:00.000Z", 6),
        comingRow("y", "2027-01-25T10:00:00.000Z", 6),
      ],
      { x: openLots("x", 6), y: openLots("y", 6) },
    );
    const data = await getHomeData();
    expect(data.homeState.state).toBe("upcoming");
    expect(data.hang).toBeNull();
    const { section, pictures } = pageIds(data);
    expect(section).toHaveLength(8);
    // The cover took x-0.
    expect(section.slice(0, 2)).toEqual(["x-1", "y-0"]);
    expect(section.filter((id) => id.startsWith("x"))).toHaveLength(4);
    expect(data.sections.highlights?.heading).toBe("Highlights from coming sales");
    expect(data.sections.highlights?.subtitle).toBe("From the sales coming up");
    expect(data.sections.highlights?.seeAll).toBeUndefined();
    // Each row's picture is a lot the sections left, never one they took.
    expect(pictures).toEqual(["x-5", "y-4"]);
    expectEachLotOnce(data);
  });

  it("coming sales with only one to three photographed lots: no section", async () => {
    serve(
      [
        comingRow("x", "2026-12-24T10:00:00.000Z", 5),
        comingRow("y", "2027-01-25T10:00:00.000Z", 5),
      ],
      {
        x: [
          ...openLots("x", 2),
          hangLot({ id: "x-bare", saleId: "x", status: "active", images: [] }),
        ],
        y: openLots("y", 1),
      },
    );
    const data = await getHomeData();
    expect(data.sections.highlights).toBeUndefined();
    expect(pageIds(data).pictures).toEqual(["x-1", "y-0"]);
  });

  it("just ended with two coming sales: the results hang, then eight highlights", async () => {
    const endedAt = "2026-11-24T02:00:00.000Z";
    const ended: SaleListRow = {
      ...saleListRow(
        hangSale({
          id: "done",
          title: "done",
          status: "ended",
          startTime: new Date("2026-11-22T12:00:00.000Z"),
          endTime: new Date(endedAt),
        }),
        [],
        10,
      ),
      resultsSummary: {
        state: "final",
        lotCount: 10,
        soldCount: 10,
        currency: "GBP",
        totalWithPremium: "100000.00",
        topLot: null,
        topLots: [],
        soldAtLaxAuctions: false,
        endedAt,
      },
    };
    const sold: Lot[] = Array.from({ length: 10 }, (_, i) =>
      hangLot({
        id: `done-${i}`,
        saleId: "done",
        status: "ended",
        hasWinner: true,
        currentPrice: String(1000 + i),
        images: [`/done-${i}.jpg`],
        imageAssets: [{ src: `/done-${i}.jpg`, width: 1200, height: 1600 }],
        categoryId: "id-paintings",
        categoryIds: ["id-paintings"],
      }),
    );
    const coming = [
      comingRow("x", "2026-12-24T10:00:00.000Z", 6),
      comingRow("y", "2027-01-25T10:00:00.000Z", 6),
    ];
    const lots: Record<string, Lot[]> = { done: sold, x: openLots("x", 6), y: openLots("y", 6) };
    fetchHomeSales
      .mockReset()
      .mockImplementation(async (q) => (q.status === "ended" ? [ended] : coming));
    fetchHomeLots.mockReset().mockImplementation(async (q) => lots[q.saleId ?? ""] ?? []);
    coverLots = sold.slice(0, 1);
    const data = await getHomeData();
    expect(data.homeState.state).toBe("justEnded");
    expect(data.hang?.kind).toBe("soldInSale");
    const { section } = pageIds(data);
    expect(section).toHaveLength(8);
    expect(data.sections.highlights?.lots.every((lot) => /^[xy]-/.test(lot.id))).toBe(true);
    expectEachLotOnce(data);
  });

  it("mixed departments: at most three of one in the eight", async () => {
    const mixed = [
      ...openLots("m", 10, "paintings"),
      ...openLots("m", 10, "watches-clocks").map((lot, i) => ({
        ...lot,
        id: `m-w${i}`,
        lotNumber: 11 + i,
      })),
      ...openLots("m", 10, "books-manuscripts").map((lot, i) => ({
        ...lot,
        id: `m-b${i}`,
        lotNumber: 21 + i,
      })),
    ];
    serve(
      [liveRow("m", "2026-11-25T12:00:00.000Z", 30), liveRow("n", "2026-11-26T12:00:00.000Z", 4)],
      {
        m: mixed,
        n: openLots("n", 4, "paintings"),
      },
    );
    const data = await getHomeData();
    // Two live sales draw no hang: paintings from both sales share one cap of three.
    const { section } = pageIds(data);
    expect(section).toHaveLength(8);
    const slugOf = (id: string) => (id.startsWith("m-w") ? "w" : id.startsWith("m-b") ? "b" : "p");
    const count = (slug: string) => section.filter((id) => slugOf(id) === slug).length;
    expect([count("p"), count("w"), count("b")]).toEqual([3, 3, 2]);
  });
});
