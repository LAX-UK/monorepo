import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { type SaleListRow, saleListRow } from "@/lib/sale-list-row";
import { DEPARTMENTS } from "@auction/domain";
import type { Category, Lot } from "@auction/types";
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
vi.mock("@/components/sections/home/get-home-cover", () => ({
  getHomeCover: async () => ({ lots: [] }),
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

describe("getHomeData with two live sales", () => {
  const liveRow = (id: string, closes: string, lotCount: number): SaleListRow =>
    saleListRow(
      hangSale({
        id,
        title: id,
        status: "active",
        startTime: new Date("2026-11-23T12:00:00.000Z"),
        endTime: new Date(closes),
      }),
      [],
      lotCount,
    );
  const liveLot = (saleId: string, i: number): Lot =>
    hangLot({
      id: `${saleId}-${i}`,
      saleId,
      status: "active",
      lotNumber: i + 1,
      images: [`/${saleId}-${i}.jpg`],
      categoryId: "id-paintings",
      categoryIds: ["id-paintings"],
    });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-24T12:00:00.000Z"));
    categories = DEPARTMENTS.map((d) => category(d.slug));
    // A small lead sale: six lots, closing first.
    const rows = [
      liveRow("lead", "2026-11-25T12:00:00.000Z", 6),
      liveRow("other", "2026-11-26T12:00:00.000Z", 7),
    ];
    const lots: Record<string, Lot[]> = {
      lead: Array.from({ length: 6 }, (_, i) => liveLot("lead", i)),
      other: Array.from({ length: 7 }, (_, i) => liveLot("other", i)),
    };
    fetchHomeSales.mockReset().mockImplementation(async (q) => (q.status === "ended" ? [] : rows));
    fetchHomeLots.mockReset().mockImplementation(async (q) => lots[q.saleId ?? ""] ?? []);
  });
  afterEach(() => vi.useRealTimers());

  it("draws no hang, so the lead sale's lots fill the rail", async () => {
    const data = await getHomeData();
    expect(data.liveNow?.cards).toHaveLength(2);
    expect(data.hang).toBeNull();
    expect(data.sections.inThisSale?.lots.length ?? 0).toBeGreaterThanOrEqual(4);
  });

  it("shows each lot once across the rail and the live cards' strips", async () => {
    const data = await getHomeData();
    const ids = [
      ...(data.sections.inThisSale?.lots ?? []).map((lot) => lot.id),
      ...(data.liveNow?.cards ?? []).flatMap((card) => card.strip?.lots.map((lot) => lot.id) ?? []),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });
});
