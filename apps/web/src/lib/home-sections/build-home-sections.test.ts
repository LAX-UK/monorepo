import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import {
  type HomeSectionsSource,
  buildHomeSections,
  homeSellingImages,
  homeSellingNeedsStaffImage,
  visibleHomeSections,
} from "@/lib/home-sections/build-home-sections";
import { type SaleListRow, saleListRow } from "@/lib/sale-list-row";
import { DEPARTMENTS, resolveHomeState } from "@auction/domain";
import type { Category } from "@auction/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const now = new Date("2026-11-02T12:00:00.000Z");

function source(
  over: Partial<HomeSectionsSource> & {
    sales?: ReturnType<typeof hangSale>[];
    soldCounts?: Record<string, number>;
  },
) {
  const { sales = [], soldCounts = {}, ...rest } = over;
  return {
    state: resolveHomeState({
      sales: sales.map((sale) =>
        sale.id in soldCounts ? { ...sale, soldLotCount: soldCounts[sale.id] } : sale,
      ),
      now,
    }),
    now,
    rows: sales.map((sale) => saleListRow(sale, [], 8)),
    lotsBySale: new Map(),
    placed: { rail: [], notable: [] },
    artistNames: {},
    categories: [],
    artists: [],
    press: [],
    ...rest,
  } satisfies HomeSectionsSource;
}

describe("buildHomeSections", () => {
  it("with no data at all, between seasons keeps only the selling band", () => {
    const empty = source({});
    expect(empty.state.state).toBe("betweenSeasons");
    const sections = buildHomeSections(empty);
    expect(visibleHomeSections(empty.state, sections)).toEqual(["forYou", "selling"]);
  });

  it("builds only the sections of the state, in the state's order", () => {
    const live = hangSale({ id: "live", status: "active" });
    const next = hangSale({
      id: "next",
      status: "scheduled",
      startTime: new Date("2026-11-10T18:00:00.000Z"),
    });
    const lots = [1, 2, 3, 4].map((n) => hangLot({ id: `l${n}`, lotNumber: n }));
    const input = source({
      sales: [live, next],
      lotsBySale: new Map([["live", lots]]),
      placed: { rail: lots, notable: [] },
    });
    const sections = buildHomeSections(input);
    expect(input.state.state).toBe("live");
    expect(visibleHomeSections(input.state, sections)).toEqual([
      "bidNow",
      "forYou",
      "comingUp",
      "selling",
      "alerts",
    ]);
    expect(sections.bidNow?.lots).toHaveLength(4);
    expect(sections.topLotsOfSale).toBeUndefined();
  });

  it("always offers the alerts sign-up in a state that lists it", () => {
    const upcoming = source({
      sales: [
        hangSale({ id: "n", status: "scheduled", startTime: new Date("2026-11-10T18:00:00.000Z") }),
      ],
    });
    expect(buildHomeSections(upcoming).alerts).toEqual({ thumbnails: [] });
  });
});

describe("the selling band and the results band", () => {
  const endedSale = (id: string, endTime: string) =>
    hangSale({
      id,
      title: id,
      status: "ended",
      startTime: new Date(new Date(endTime).getTime() - 2 * 86_400_000),
      endTime: new Date(endTime),
    });
  const soldLot = (id: string, saleId: string, price: string) =>
    hangLot({
      id,
      saleId,
      status: "ended",
      hasWinner: true,
      currentPrice: price,
      images: [`/img/${id}.jpg`],
    });
  const unsoldLot = (id: string, saleId: string) =>
    hangLot({ id, saleId, status: "ended", hasWinner: false, images: [`/img/${id}.jpg`] });
  // Between seasons: the newest sale ended more than 90 days ago.
  const winter = endedSale("winter", "2026-07-10T20:00:00.000Z");
  const autumn = endedSale("autumn", "2026-06-01T20:00:00.000Z");
  const summer = endedSale("summer", "2026-05-01T20:00:00.000Z");
  const finalRow = (sale: ReturnType<typeof hangSale>, soldCount: number): SaleListRow => ({
    ...saleListRow(sale, [], 6),
    resultsSummary: {
      state: "final",
      lotCount: 6,
      soldCount,
      currency: "GBP",
      totalWithPremium: "5000",
      topLot: null,
      topLots: [],
      soldAtLaxAuctions: false,
      endedAt: sale.endTime.toISOString(),
    },
  });

  it("skips a newer sale that sold nothing, for the results band and the selling pictures", () => {
    const input = source({
      sales: [winter, autumn],
      soldCounts: { winter: 0, autumn: 2 },
      lotsBySale: new Map([
        ["winter", [unsoldLot("w1", "winter")]],
        ["autumn", [soldLot("a1", "autumn", "900"), soldLot("a2", "autumn", "1200")]],
      ]),
    });
    input.rows = [finalRow(winter, 0), finalRow(autumn, 2)];
    expect(input.state.state).toBe("betweenSeasons");
    expect(input.state.resultsBandSaleIds).toEqual(["autumn"]);
    const sections = buildHomeSections(input);
    expect(sections.recentResults?.rows.map((r) => r.title)).toEqual(["autumn"]);
    expect(sections.selling).toMatchObject({
      source: "sold",
      imageUrls: ["/img/a2.jpg", "/img/a1.jpg"],
      caption: null,
    });
  });

  it("outside between seasons the results rows are the last 90 days, not the full year", () => {
    const live = hangSale({ id: "live", status: "active" });
    const recent = endedSale("recent", "2026-09-03T20:00:00.000Z");
    const older = endedSale("older", "2026-04-16T20:00:00.000Z");
    const input = source({ sales: [live, recent, older], soldCounts: { recent: 3, older: 5 } });
    input.rows = [saleListRow(live, [], 8), finalRow(recent, 3), finalRow(older, 5)];
    expect(input.state.state).toBe("live");
    expect(input.state.resultsBandSaleIds).toEqual(["recent", "older"]);
    const band = buildHomeSections(input).recentResults;
    expect(band?.rows.map((r) => r.title)).toEqual(["recent"]);
    expect(band?.subtitle).toBe("Prices include buyer’s premium");
  });

  it("between seasons shows the latest sale of the twelve months, with its subtitle", () => {
    const input = source({ sales: [winter, autumn], soldCounts: { winter: 2, autumn: 2 } });
    input.rows = [finalRow(winter, 2), finalRow(autumn, 2)];
    const band = buildHomeSections(input).recentResults;
    expect(band?.rows.map((r) => r.title)).toEqual(["winter"]);
    expect(band?.subtitle).toBe("The last twelve months at lax bid");
  });

  it("tops the selling pictures up from the next newest sale with sold works", () => {
    const input = source({
      sales: [autumn, summer],
      soldCounts: { autumn: 1, summer: 3 },
      lotsBySale: new Map([["autumn", [soldLot("a1", "autumn", "900")]]]),
    });
    // Summer's lots were not read in full: its preview lots from the sales list are used.
    input.rows = [
      finalRow(autumn, 1),
      { ...finalRow(summer, 3), lots: [soldLot("s1", "summer", "400"), unsoldLot("s2", "summer")] },
    ];
    expect(buildHomeSections(input).selling?.imageUrls).toEqual(["/img/a1.jpg", "/img/s1.jpg"]);
  });

  it("with nothing sold, shows the highlights of the sale coming up, labelled", () => {
    const next = hangSale({
      id: "next",
      status: "scheduled",
      startTime: new Date("2027-03-01T10:00:00.000Z"),
      endTime: new Date("2027-03-03T10:00:00.000Z"),
      featuredLotIds: ["n2"],
    });
    const lots = [
      hangLot({ id: "n1", saleId: "next", lotNumber: 1, status: "scheduled", images: ["/n1.jpg"] }),
      hangLot({ id: "n2", saleId: "next", lotNumber: 2, status: "scheduled", images: ["/n2.jpg"] }),
    ];
    const input = source({ sales: [winter, next], soldCounts: { winter: 0 } });
    input.rows = [finalRow(winter, 0), saleListRow(next, lots, 2)];
    expect(input.state.state).toBe("betweenSeasons");
    expect(homeSellingNeedsStaffImage(input)).toBe(false);
    expect(buildHomeSections(input).selling).toMatchObject({
      source: "comingUp",
      imageUrls: ["/n2.jpg", "/n1.jpg"],
      caption: "Coming up at lax bid",
    });
  });

  it("never shows a live sale's lots as coming up: with only a live sale, staff's still is used", () => {
    const live = hangSale({
      id: "live",
      status: "active",
      startTime: new Date("2026-11-01T10:00:00.000Z"),
      endTime: new Date("2026-11-04T10:00:00.000Z"),
    });
    const lots = [
      hangLot({ id: "l1", saleId: "live", lotNumber: 1, status: "active", images: ["/l1.jpg"] }),
    ];
    const input = source({
      sales: [live, winter],
      soldCounts: { winter: 0 },
      lotsBySale: new Map([["live", lots]]),
    });
    input.rows = [saleListRow(live, lots, 1), finalRow(winter, 0)];
    expect(input.state.liveSaleIds).toEqual(["live"]);
    expect(input.state.comingUpSaleIds).toEqual([]);
    expect(homeSellingImages(input).source).toBe("placeholder");
    expect(homeSellingNeedsStaffImage(input)).toBe(true);
    expect(homeSellingImages({ ...input, sellingStaffImage: "uploads/home.jpg" })).toMatchObject({
      source: "staff",
      imageUrls: ["uploads/home.jpg"],
    });
  });

  it("with nothing sold or coming up, asks for and shows staff's still picture", () => {
    const input = source({ sales: [winter], soldCounts: { winter: 0 } });
    expect(homeSellingNeedsStaffImage(input)).toBe(true);
    expect(
      buildHomeSections({ ...input, sellingStaffImage: "uploads/home.jpg" }).selling,
    ).toMatchObject({ source: "staff", imageUrls: ["uploads/home.jpg"], caption: null });
  });

  it("falls back to the placeholder when staff set no picture", () => {
    const input = source({ sales: [winter], soldCounts: { winter: 0 } });
    expect(buildHomeSections({ ...input, sellingStaffImage: null }).selling).toMatchObject({
      source: "placeholder",
      imageUrls: [],
    });
  });
});

describe("buildHomeSections: Coming up pictures", () => {
  const live = hangSale({ id: "live", status: "active" });
  const next = hangSale({
    id: "next",
    status: "scheduled",
    startTime: new Date("2026-11-10T18:00:00.000Z"),
  });
  const lotsOf = (saleId: string, n: number) =>
    Array.from({ length: n }, (_, i) =>
      hangLot({
        id: `${saleId}${i}`,
        saleId,
        lotNumber: i + 1,
        status: "scheduled",
        categoryId: `d${i}`,
      }),
    );

  it("draws a row's picture from the lots read for it, leaving out lots the page placed", () => {
    const railLots = lotsOf("live", 4);
    const input = source({
      sales: [live, next],
      lotsBySale: new Map([["live", railLots]]),
      placed: { rail: railLots, notable: [] },
      claimedLotIds: new Set(["next0"]),
      comingUpLots: new Map([["next", lotsOf("next", 5)]]),
    });
    expect(buildHomeSections(input).comingUp?.rows[0]?.picture).toMatchObject({
      kind: "lot",
      lotId: "next1",
    });
  });

  it("draws the placeholder when the page placed every lot read for the sale", () => {
    const input = source({
      sales: [live, next],
      claimedLotIds: new Set(["next0", "next1", "next2", "next3", "next4"]),
      comingUpLots: new Map([["next", lotsOf("next", 5)]]),
    });
    expect(buildHomeSections(input).comingUp?.rows[0]?.picture).toEqual({ kind: "none" });
  });
});

describe("buildHomeSections: Departments and the Coming up pictures", () => {
  const next = hangSale({
    id: "next",
    status: "scheduled",
    startTime: new Date("2026-11-10T18:00:00.000Z"),
  });
  const cat = (slug: string, heroImageKey: string | null) => ({
    id: `id-${slug}`,
    name: slug,
    slug,
    description: null,
    archived: false,
    sortOrder: 0,
    parentId: null,
    heroImageKey,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const lot = (n: number, categoryId: string, over: Record<string, unknown> = {}) =>
    hangLot({
      id: `next${n}`,
      saleId: "next",
      lotNumber: n,
      status: "scheduled",
      categoryId,
      categoryIds: [categoryId],
      images: [`/img/next${n}.jpg`],
      ...over,
    });

  it("does not repeat a Coming up picture's lot as a department's picture", () => {
    const rowLots = [
      lot(1, "id-paintings"),
      lot(2, "id-drawings"),
      lot(3, "id-prints"),
      lot(4, "x"),
    ];
    // The sale's lots were read for the page, so the departments can see them: the paintings tile
    // has no staff picture, and its only lot is the picture of the row above.
    const spare = lot(9, "id-paintings", {
      images: ["/img/spare.jpg"],
      endTime: new Date("2020-01-01T00:00:00.000Z"),
    });
    const input = source({
      sales: [hangSale({ id: "live", status: "active" }), next],
      lotsBySale: new Map([["next", [...rowLots, spare]]]),
      comingUpLots: new Map([["next", rowLots]]),
      categories: [
        cat("paintings", null),
        cat("drawings", "staff/drawings.jpg"),
        cat("prints", "staff/prints.jpg"),
        cat("sculpture", "staff/sculpture.jpg"),
      ],
    });
    const sections = buildHomeSections(input);
    expect(sections.comingUp?.rows[0]?.picture).toMatchObject({
      kind: "lot",
      src: "/img/next1.jpg",
    });
    const paintings = sections.departments?.find((d) => d.name === "Paintings");
    expect(paintings?.imageUrl).toBe("/img/spare.jpg");
  });
});

describe("notable results", () => {
  const sale = hangSale({
    id: "past",
    title: "past",
    status: "ended",
    startTime: new Date("2026-05-01T18:00:00.000Z"),
    endTime: new Date("2026-05-03T20:00:00.000Z"),
  });
  const sold = (n: number, price: string) =>
    hangLot({
      id: `n${n}`,
      saleId: "past",
      status: "ended",
      hasWinner: true,
      currentPrice: price,
      images: [`/img/n${n}.jpg`],
    });
  const between = (notable: ReturnType<typeof sold>[]) =>
    source({ sales: [sale], soldCounts: { past: 9 }, placed: { rail: [], notable } });

  it("leads between seasons, ahead of the recent results", () => {
    const input = between([1, 2, 3, 4].map((n) => sold(n, `${n}00`)));
    const sections = buildHomeSections(input);
    expect(input.state.sections.slice(0, 2)).toEqual(["forYou", "notableResults"]);
    expect(visibleHomeSections(input.state, sections).slice(0, 2)).toEqual([
      "forYou",
      "notableResults",
    ]);
  });

  it("is hidden with fewer than four lots", () => {
    const sections = buildHomeSections(between([1, 2, 3].map((n) => sold(n, "100"))));
    expect(sections.notableResults).toBeUndefined();
  });

  it("is not part of any other state", () => {
    const live = source({ sales: [hangSale({ id: "live", status: "active" })] });
    expect(live.state.sections).not.toContain("notableResults");
  });
});

describe("the alerts pictures", () => {
  const withResults = (input: HomeSectionsSource): HomeSectionsSource => ({
    ...input,
    state: {
      ...input.state,
      resultsBandSaleIds: ["past"],
      sections: [...input.state.sections, "alerts"],
    },
  });
  const media = "https://media.example.test";
  const staffPictureUrl = (slug: string | undefined) => `${media}/staff/${slug}.jpg`;
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", media);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  const srcsOf = (input: HomeSectionsSource) =>
    buildHomeSections(input).alerts?.thumbnails.map((t) => t.src);
  const lotOf = (id: string, saleId: string, over: Parameters<typeof hangLot>[0] = {}) =>
    hangLot({
      id,
      saleId,
      lotNumber: Number(id.replace(/\D/g, "")) || 1,
      images: [`/img/${id}.jpg`],
      ...over,
    });
  const endedSale = hangSale({
    id: "past",
    status: "ended",
    startTime: new Date("2026-06-01T10:00:00.000Z"),
    endTime: new Date("2026-06-03T20:00:00.000Z"),
  });
  const soldLot = (id: string, price: string) =>
    lotOf(id, "past", { status: "ended", hasWinner: true, currentPrice: price });
  const live = hangSale({ id: "live", status: "active" });
  const next = hangSale({
    id: "next",
    status: "scheduled",
    startTime: new Date("2026-11-10T18:00:00.000Z"),
  });
  const category = (slug: string): Category => ({
    id: `id-${slug}`,
    name: slug,
    slug,
    description: null,
    archived: false,
    sortOrder: 0,
    parentId: null,
    heroImageKey: `staff/${slug}.jpg`,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const departmentCovers = DEPARTMENTS.map((d) => category(d.slug));

  it("uses the sold works of the results band first", () => {
    const input = source({
      sales: [endedSale],
      soldCounts: { past: 2 },
      lotsBySale: new Map([["past", [soldLot("s1", "500"), soldLot("s2", "900")]]]),
    });
    expect(srcsOf(withResults(input))).toEqual(["/img/s2.jpg", "/img/s1.jpg"]);
  });

  it("between seasons, uses the sold works in the sales-list preview when no full read was made", () => {
    const lots = [
      soldLot("s1", "500"),
      soldLot("s2", "900"),
      soldLot("s3", "700"),
      soldLot("s4", "300"),
    ];
    const input = source({ sales: [endedSale], soldCounts: { past: 4 } });
    input.rows = [saleListRow(endedSale, lots, 4)];
    const withBand = withResults(input);
    expect(withBand.state.state).toBe("betweenSeasons");
    expect(withBand.lotsBySale.size).toBe(0);
    expect(srcsOf(withBand)).toEqual(["/img/s2.jpg", "/img/s3.jpg", "/img/s1.jpg"]);
  });

  it("with no results, shows live lots then upcoming lots, in catalogue order", () => {
    const input = source({
      sales: [live, next],
      lotsBySale: new Map([
        ["live", [lotOf("l2", "live", { lotNumber: 2 }), lotOf("l1", "live", { lotNumber: 1 })]],
        ["next", [lotOf("n1", "next")]],
      ]),
    });
    expect(srcsOf(input)).toEqual(["/img/l1.jpg", "/img/l2.jpg", "/img/n1.jpg"]);
  });

  it("skips withdrawn, unsold and unphotographed lots", () => {
    const input = source({
      sales: [live],
      lotsBySale: new Map([
        [
          "live",
          [
            lotOf("w1", "live", { status: "cancelled" }),
            lotOf("e1", "live", { status: "ended" }),
            lotOf("d1", "live", { status: "draft" }),
            lotOf("p1", "live", { images: [] }),
            lotOf("ok", "live"),
          ],
        ],
      ]),
    });
    expect(srcsOf(input)).toEqual(["/img/ok.jpg"]);
  });

  it("uses a coming-up sale's own lots when lotsBySale holds none for it", () => {
    const input = source({
      sales: [next],
      lotsBySale: new Map([["next", []]]),
      comingUpLots: new Map([["next", [lotOf("n1", "next"), lotOf("n2", "next")]]]),
    });
    expect(srcsOf(input)).toEqual(["/img/n1.jpg", "/img/n2.jpg"]);
  });

  it("leaves Coming up unchanged: the same merged lots draw its picture", () => {
    const input = source({
      sales: [live, next],
      lotsBySale: new Map([["next", []]]),
      comingUpLots: new Map([["next", [lotOf("n1", "next", { status: "scheduled" })]]]),
    });
    expect(buildHomeSections(input).comingUp?.rows[0]?.picture).toMatchObject({
      kind: "lot",
      lotId: "n1",
    });
  });

  it("skips a non-public scheduled sale and a voided lot", () => {
    const hidden = hangSale({
      id: "hidden",
      status: "scheduled",
      isTest: true,
      startTime: new Date("2026-11-11T18:00:00.000Z"),
    });
    const input = source({
      sales: [next, hidden],
      comingUpLots: new Map([
        ["next", [lotOf("v1", "next", { status: "cancelled" }), lotOf("ok", "next")]],
        ["hidden", [lotOf("h1", "hidden")]],
      ]),
    });
    expect(srcsOf(input)).toEqual(["/img/ok.jpg"]);
  });

  it("with nothing else, shows the department pictures", () => {
    const input = source({ sales: [next], categories: departmentCovers });
    expect(srcsOf(input)).toEqual(DEPARTMENTS.slice(0, 3).map((d) => staffPictureUrl(d.slug)));
  });

  it("fills from results, then upcoming lots, then departments, without repeats", () => {
    const input = source({
      sales: [endedSale, next],
      soldCounts: { past: 1 },
      categories: departmentCovers,
      lotsBySale: new Map([
        ["past", [soldLot("s1", "500")]],
        ["next", [lotOf("n1", "next")]],
      ]),
    });
    expect(srcsOf(withResults(input))).toEqual([
      "/img/s1.jpg",
      "/img/n1.jpg",
      staffPictureUrl(DEPARTMENTS[0]?.slug),
    ]);
  });

  it("is empty when there is nothing to show", () => {
    expect(srcsOf(source({ sales: [next] }))).toEqual([]);
  });
});
