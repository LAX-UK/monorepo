import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { lotIdsOf } from "@/lib/home-sections/sale-picture";
import { type SaleListRow, saleListRow } from "@/lib/sale-list-row";
import { DEPARTMENTS } from "@auction/domain";
import type { Category, Lot, Sale } from "@auction/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type SalesQuery = { status?: string; pinned?: boolean };
const fetchHomeSales = vi.fn<(q: SalesQuery) => Promise<SaleListRow[]>>();
const fetchHomeLots = vi.fn<(q: { saleId?: string; ids?: string[] }) => Promise<Lot[]>>();
vi.mock("@/components/sections/home/home-fetchers", () => ({
  fetchHomeSales: (q: SalesQuery) => fetchHomeSales(q),
  fetchHomeLots: (q: { saleId?: string; ids?: string[] }) => fetchHomeLots(q),
  fetchHomeSellingStaffImage: async () => null,
}));
let categories: Category[] = [];
vi.mock("@/components/sections/home/get-home-extras", () => ({
  getHomeExtras: async () => ({ categories, artists: [], press: [], treatments: {} }),
}));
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

import { buildHomeComposition } from "./build-home-composition";
import { getHomeData } from "./get-home-data";
import type { HomeComposition } from "./get-home-data.types";

const NOW = new Date("2026-11-24T12:00:00.000Z");

const category = (slug: string): Category => ({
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

const endedRow = (id: string, endTime: string, lotCount: number): SaleListRow => ({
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
    soldCount: lotCount,
    currency: "GBP",
    totalWithPremium: "100000.00",
    topLot: null,
    topLots: [],
    soldAtLaxAuctions: false,
    endedAt: endTime,
  },
});

/** `count` open lots with photographs, departments cycling through `slugs`. */
const openLots = (saleId: string, count: number, slugs: string[] = ["paintings"]): Lot[] =>
  Array.from({ length: count }, (_, i) => {
    const slug = slugs[i % slugs.length] as string;
    return hangLot({
      id: `${saleId}-${i}`,
      saleId,
      status: "active",
      lotNumber: i + 1,
      images: [`/${saleId}-${i}.jpg`],
      categoryId: `id-${slug}`,
      categoryIds: [`id-${slug}`],
    });
  });

const soldLots = (saleId: string, count: number): Lot[] =>
  Array.from({ length: count }, (_, i) =>
    hangLot({
      id: `${saleId}-${i}`,
      saleId,
      status: "ended",
      hasWinner: true,
      currentPrice: String(10000 - i * 100),
      images: [`/${saleId}-${i}.jpg`],
      categoryId: "id-paintings",
      categoryIds: ["id-paintings"],
    }),
  );

type Fixture = { rows: SaleListRow[]; lots: Record<string, Lot[]> };

const fixtures: Record<string, () => Fixture> = {
  "two live sales, mixed departments, three coming": () => {
    const mixed = ["paintings", "watches-clocks", "motor-cars", "jewellery"];
    return {
      rows: [
        liveRow("lead", "2026-11-25T12:00:00.000Z", 12),
        liveRow("other", "2026-11-26T12:00:00.000Z", 12),
        comingRow("n1", "2026-12-24T10:00:00.000Z", 6),
        comingRow("n2", "2027-01-25T10:00:00.000Z", 7),
      ],
      lots: {
        lead: openLots("lead", 12, mixed),
        other: openLots("other", 12, mixed),
        n1: openLots("n1", 6),
        n2: openLots("n2", 7),
      },
    };
  },
  "three live sales with featured lots and a pin": () => {
    const pinned = liveRow("c", "2026-11-28T12:00:00.000Z", 20, { homePinOrder: 1 });
    return {
      rows: [
        liveRow("a", "2026-11-25T12:00:00.000Z", 20, { featuredLotIds: ["a-9", "a-4"] }),
        liveRow("b", "2026-11-26T12:00:00.000Z", 20, { featuredLotIds: ["b-2"] }),
        pinned,
      ],
      lots: { a: openLots("a", 20), b: openLots("b", 20), c: openLots("c", 20) },
    };
  },
  "one live sale, no featured lots": () => ({
    rows: [
      liveRow("solo", "2026-11-25T12:00:00.000Z", 30),
      comingRow("n1", "2026-12-24T10:00:00.000Z", 8),
    ],
    lots: { solo: openLots("solo", 30), n1: openLots("n1", 8) },
  }),
  "one live sale, one featured lot": () => ({
    rows: [liveRow("solo", "2026-11-25T12:00:00.000Z", 30, { featuredLotIds: ["solo-20"] })],
    lots: { solo: openLots("solo", 30) },
  }),
  "a featured lot that is no longer on sale": () => ({
    rows: [liveRow("solo", "2026-11-25T12:00:00.000Z", 30, { featuredLotIds: ["solo-0"] })],
    lots: {
      solo: openLots("solo", 30).map((lot) =>
        lot.id === "solo-0" ? { ...lot, status: "cancelled" as const } : lot,
      ),
    },
  }),
  "coming sales only": () => ({
    rows: [
      comingRow("n1", "2026-12-24T10:00:00.000Z", 6),
      comingRow("n2", "2027-01-25T10:00:00.000Z", 7),
    ],
    lots: { n1: openLots("n1", 6), n2: openLots("n2", 7) },
  }),
  "between seasons": () => ({
    rows: [],
    lots: { autumn: soldLots("autumn", 30), spring: soldLots("spring", 30) },
  }),
};

/** Between seasons, the ended sales the home page reads for its results. */
const endedFor = (name: string): SaleListRow[] =>
  name === "between seasons"
    ? [
        endedRow("autumn", "2026-07-20T18:00:00.000Z", 30),
        endedRow("spring", "2026-03-20T18:00:00.000Z", 30),
      ]
    : [];

type PageLotIds = Pick<HomeComposition, "cover" | "hang" | "alsoLive" | "sections">;

/** The lot ids each place on the page shows, in order. */
function lotIdsBySection({ cover, hang, alsoLive, sections }: PageLotIds) {
  const ids = (lots: readonly { id: string }[] | undefined) => (lots ?? []).map((l) => l.id);
  return {
    cover: ids(cover.lots),
    hang: (hang?.works ?? []).map((work) => work.lotId),
    alsoLiveSales: (alsoLive?.rows ?? []).map((row) => row.id),
    bidNow: ids(sections.bidNow?.lots),
    highlights: ids(sections.highlights?.lots),
    topLotsOfSale: ids(sections.topLotsOfSale?.lots),
    notableResults: ids(sections.notableResults?.lots),
    comingUpPictures: lotIdsOf((sections.comingUp?.rows ?? []).map((row) => row.picture)),
  };
}

/** What each fixture showed before the composition was split out of `getHomeData`. */
const EXPECTED_LOT_IDS: Record<string, ReturnType<typeof lotIdsBySection>> = {
  "two live sales, mixed departments, three coming": {
    cover: ["lead-0"],
    hang: [],
    alsoLiveSales: ["other"],
    bidNow: ["lead-1", "other-0", "lead-2", "other-1", "lead-3", "other-2", "lead-4", "other-3"],
    highlights: [],
    topLotsOfSale: [],
    notableResults: [],
    comingUpPictures: ["n1-0", "n2-0"],
  },
  "three live sales with featured lots and a pin": {
    cover: ["a-0"],
    hang: [],
    alsoLiveSales: ["a", "b"],
    bidNow: ["c-0", "a-9", "b-2", "c-1", "a-4", "b-0", "c-2", "a-1"],
    highlights: [],
    topLotsOfSale: [],
    notableResults: [],
    comingUpPictures: [],
  },
  "one live sale, no featured lots": {
    cover: ["solo-0"],
    hang: [
      "solo-1",
      "solo-2",
      "solo-3",
      "solo-4",
      "solo-5",
      "solo-6",
      "solo-7",
      "solo-8",
      "solo-9",
      "solo-10",
      "solo-11",
      "solo-12",
    ],
    alsoLiveSales: [],
    bidNow: [
      "solo-13",
      "solo-14",
      "solo-15",
      "solo-16",
      "solo-17",
      "solo-18",
      "solo-19",
      "solo-20",
    ],
    highlights: [],
    topLotsOfSale: [],
    notableResults: [],
    comingUpPictures: ["n1-0"],
  },
  "one live sale, one featured lot": {
    cover: ["solo-0"],
    hang: [
      "solo-1",
      "solo-2",
      "solo-3",
      "solo-4",
      "solo-5",
      "solo-6",
      "solo-7",
      "solo-8",
      "solo-9",
      "solo-10",
      "solo-11",
      "solo-12",
    ],
    alsoLiveSales: [],
    bidNow: [
      "solo-20",
      "solo-13",
      "solo-14",
      "solo-15",
      "solo-16",
      "solo-17",
      "solo-18",
      "solo-19",
    ],
    highlights: [],
    topLotsOfSale: [],
    notableResults: [],
    comingUpPictures: [],
  },
  "a featured lot that is no longer on sale": {
    cover: ["solo-0"],
    hang: [
      "solo-1",
      "solo-2",
      "solo-3",
      "solo-4",
      "solo-5",
      "solo-6",
      "solo-7",
      "solo-8",
      "solo-9",
      "solo-10",
      "solo-11",
      "solo-12",
    ],
    alsoLiveSales: [],
    bidNow: [
      "solo-13",
      "solo-14",
      "solo-15",
      "solo-16",
      "solo-17",
      "solo-18",
      "solo-19",
      "solo-20",
    ],
    highlights: [],
    topLotsOfSale: [],
    notableResults: [],
    comingUpPictures: [],
  },
  "coming sales only": {
    cover: ["n1-0"],
    hang: [],
    alsoLiveSales: [],
    bidNow: [],
    highlights: ["n1-1", "n2-0", "n1-2", "n2-1", "n1-3", "n2-2", "n1-4", "n2-3"],
    topLotsOfSale: [],
    notableResults: [],
    comingUpPictures: ["n1-5", "n2-4"],
  },
  "between seasons": {
    cover: [],
    hang: [
      "autumn-0",
      "spring-0",
      "autumn-1",
      "spring-1",
      "autumn-2",
      "spring-2",
      "autumn-3",
      "spring-3",
      "autumn-4",
      "spring-4",
      "autumn-5",
      "spring-5",
    ],
    alsoLiveSales: [],
    bidNow: [],
    highlights: [],
    topLotsOfSale: [],
    notableResults: [
      "autumn-6",
      "spring-6",
      "autumn-7",
      "spring-7",
      "autumn-8",
      "spring-8",
      "autumn-9",
      "spring-9",
    ],
    comingUpPictures: [],
  },
};

function serve({ rows, lots }: Fixture, ended: SaleListRow[] = [], pinned: SaleListRow[] = []) {
  fetchHomeSales
    .mockReset()
    .mockImplementation(async (q) => (q.pinned ? pinned : q.status === "ended" ? ended : rows));
  fetchHomeLots.mockReset().mockImplementation(async (q) => lots[q.saleId ?? ""] ?? []);
  coverLots = (rows[0] ? (lots[rows[0].sale.id] ?? []) : []).slice(0, 1);
}

const lotIds = (lots: readonly { id: string }[] | undefined) => (lots ?? []).map((l) => l.id);

describe("buildHomeComposition", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    categories = DEPARTMENTS.map((d) => category(d.slug));
  });
  afterEach(() => {
    vi.useRealTimers();
    coverLots = [];
  });

  describe("matches the public page, section by section", () => {
    for (const [name, make] of Object.entries(fixtures)) {
      it(name, async () => {
        serve(make(), endedFor(name));
        const composition = await buildHomeComposition(NOW);
        const page = await getHomeData();

        // The expected ids are literals, taken from the page as it was before the composition
        // was split out, so the refactor is checked against the old output.
        expect(lotIdsBySection(page)).toEqual(EXPECTED_LOT_IDS[name]);
        expect(lotIdsBySection(composition)).toEqual(EXPECTED_LOT_IDS[name]);
        expect(page.homeState).toEqual(composition.homeState);
        expect(page.cover).toEqual(composition.cover);
        expect(page.hang).toEqual(composition.hang);
        expect(page.alsoLive).toEqual(composition.alsoLive);
        expect(page.sections).toEqual(composition.sections);
        expect(page.jsonLdListFallback).toEqual(composition.jsonLdListFallback);
        expect(page.upcomingSales).toEqual(composition.upcomingSales);
        expect(Object.keys(page).sort()).toEqual(
          [
            "alsoLive",
            "canParticipate",
            "cover",
            "hang",
            "homeState",
            "isAuthenticated",
            "jsonLdListFallback",
            "sections",
            "upcomingSales",
            "watchedLotIds",
          ].sort(),
        );
      });
    }
  });

  describe("trace", () => {
    it("says which place took each lot, and every lot once", async () => {
      serve(fixtures["two live sales, mixed departments, three coming"]?.() as Fixture);
      const { sections, hang, cover, trace } = await buildHomeComposition(NOW);
      const rail = lotIds(sections.bidNow?.lots);
      expect(rail).toHaveLength(8);
      for (const id of rail) expect(trace.claimedBy.get(id)).toBe("rail");
      for (const work of hang?.works ?? []) expect(trace.claimedBy.get(work.lotId)).toBe("hang");
      for (const id of lotIds(cover.lots)) expect(trace.claimedBy.get(id)).toBe("hero");
    });

    it("records why the lots section took each lot, matching what it shows", async () => {
      serve(fixtures["three live sales with featured lots and a pin"]?.() as Fixture);
      const { sections, trace } = await buildHomeComposition(NOW);
      const rail = lotIds(sections.bidNow?.lots);
      expect([...(trace.pool?.taken.keys() ?? [])].sort()).toEqual([...rail].sort());
      // The pinned sale takes the first turn; the featured lots lead their sales.
      expect(trace.pool?.taken.get(rail[0] as string)?.saleId).toBe("c");
      expect(trace.pool?.taken.get("a-9")?.featuredRank).toBe(1);
      expect(trace.pool?.taken.get("a-4")?.featuredRank).toBe(2);
      expect(trace.pool?.taken.get("b-2")?.featuredRank).toBe(1);
    });

    it("takes no lots into the pool in a state without a lots section", async () => {
      serve(fixtures["between seasons"]?.() as Fixture, [
        endedRow("autumn", "2026-07-20T18:00:00.000Z", 30),
      ]);
      const { trace } = await buildHomeComposition(NOW);
      expect(trace.pool?.taken.size ?? 0).toBe(0);
    });

    describe("pinned sales outside the sales read", () => {
      const fixture = (): Fixture => {
        const rows = [liveRow("a", "2026-11-26T12:00:00.000Z", 20)];
        return { rows, lots: { a: openLots("a", 20), z: openLots("z", 20) } };
      };
      const pinnedZ = () => liveRow("z", "2026-11-29T12:00:00.000Z", 20, { homePinOrder: 1 });

      it("reads a pinned sale the 12 sales read missed, once", async () => {
        serve(fixture(), [], [pinnedZ()]);
        const { homeState, trace } = await buildHomeComposition(NOW);
        expect(homeState.liveSaleIds.filter((id) => id === "z")).toHaveLength(1);
        expect(homeState.liveSaleIds).toContain("z");
        // The pinned sale takes the first turn of the lots section.
        const rail = [...(trace.pool?.taken.keys() ?? [])];
        expect(trace.pool?.taken.get(rail[0] as string)?.saleId).toBe("z");
      });

      it("does not double a pinned sale the sales read already holds", async () => {
        const pinnedA = liveRow("a", "2026-11-26T12:00:00.000Z", 20, { homePinOrder: 1 });
        const { rows, lots } = fixture();
        serve({ rows: [pinnedA, ...rows.slice(1)], lots }, [], [pinnedA]);
        const { homeState } = await buildHomeComposition(NOW);
        expect(homeState.liveSaleIds.filter((id) => id === "a")).toHaveLength(1);
      });

      it("asks for the pinned sales once, scheduled or live only", async () => {
        serve(fixture(), [], []);
        await buildHomeComposition(NOW);
        const asks = fetchHomeSales.mock.calls.filter(([q]) => q.pinned);
        expect(asks).toHaveLength(1);
        expect(asks[0]?.[0]).toMatchObject({ statuses: ["scheduled", "active"], limit: 3 });
      });

      it("still builds the page when the pinned read fails", async () => {
        serve(fixture());
        fetchHomeSales.mockImplementation(async (q) => {
          if (q.pinned) throw new Error("down");
          return q.status === "ended" ? [] : fixture().rows;
        });
        const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const composition = await buildHomeComposition(NOW);
        expect(composition.salesLoaded).toBe(true);
        expect(composition.homeState.liveSaleIds).toEqual(["a"]);
        error.mockRestore();
      });

      it("does not read or show pinned sales when the sales read failed", async () => {
        fetchHomeLots.mockReset().mockResolvedValue([]);
        fetchHomeSales.mockReset().mockImplementation(async (q) => {
          if (q.pinned) return fixture().rows;
          throw new Error("down");
        });
        const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const composition = await buildHomeComposition(NOW);
        expect(composition.salesLoaded).toBe(false);
        expect(composition.homeState.liveSaleIds).toEqual([]);
        expect(fetchHomeSales.mock.calls.some(([q]) => q.pinned)).toBe(false);
        error.mockRestore();
      });
    });

    it("reports a failed sales read, and shows no sale", async () => {
      fetchHomeSales.mockReset().mockRejectedValue(new Error("down"));
      fetchHomeLots.mockReset().mockResolvedValue([]);
      const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const composition = await buildHomeComposition(NOW);
      expect(composition.salesLoaded).toBe(false);
      expect(composition.cover.lots).toEqual([]);
      error.mockRestore();
    });
  });
});
