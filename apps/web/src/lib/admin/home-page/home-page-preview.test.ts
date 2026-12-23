import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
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
  getHomeCover: async () => ({ lots: coverLots, slides: [], leadSale: null }),
  neutralHomeCover: () => ({ lots: [], slides: [], leadSale: null }),
}));
vi.mock("@/lib/data/artist-names.server", () => ({ cachedResolveArtistNames: async () => ({}) }));
vi.mock("@/lib/data/http/session.server", () => ({ getServerSessionUser: async () => null }));
vi.mock("@/lib/data/http/watchlist.server", () => ({
  getServerWatchedLotIdSet: async () => new Set<string>(),
}));

import { buildHomeComposition } from "@/components/sections/home/build-home-composition";
import { getHomeData } from "@/components/sections/home/get-home-data";
import {
  type PreviewBlock,
  type PreviewLot,
  explainHomePage,
  lotLine,
  missingLine,
  originLabel,
} from "./home-page-preview";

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

const liveRow = (id: string, closes: string, over: Partial<Sale> = {}) =>
  saleListRow(
    hangSale({
      id,
      title: `Sale ${id}`,
      status: "active",
      startTime: new Date("2026-11-23T12:00:00.000Z"),
      endTime: new Date(closes),
      ...over,
    }),
    [],
    20,
  );

const comingRow = (id: string, opens: string) =>
  saleListRow(
    hangSale({
      id,
      title: `Sale ${id}`,
      status: "scheduled",
      startTime: new Date(opens),
      endTime: new Date(new Date(opens).getTime() + 86_400_000),
    }),
    [],
    8,
  );

const MIXED = ["paintings", "watches-clocks", "motor-cars", "jewellery"];
const openLots = (saleId: string, count: number, slugs: string[] = MIXED): Lot[] =>
  Array.from({ length: count }, (_, i) => {
    const slug = slugs[i % slugs.length] as string;
    return hangLot({
      id: `${saleId}-${i}`,
      saleId,
      status: "active",
      lotNumber: i + 1,
      title: `Work ${saleId}${i}`,
      images: [`/${saleId}-${i}.jpg`],
      categoryId: `id-${slug}`,
      categoryIds: [`id-${slug}`],
    });
  });

type Fixture = { rows: SaleListRow[]; lots: Record<string, Lot[]> };

function serve({ rows, lots }: Fixture, ended: SaleListRow[] = [], pinned: SaleListRow[] = []) {
  fetchHomeSales
    .mockReset()
    .mockImplementation(async (q) => (q.pinned ? pinned : q.status === "ended" ? ended : rows));
  fetchHomeLots.mockReset().mockImplementation(async (q) => lots[q.saleId ?? ""] ?? []);
  const lead = rows.find((row) => row.sale.homePinOrder != null) ?? rows[0];
  coverLots = (lead ? (lots[lead.sale.id] ?? []) : []).slice(0, 1);
}

const fixtures: Record<string, () => Fixture> = {
  "three live sales with featured lots and a pin": () => ({
    rows: [
      liveRow("a", "2026-11-25T12:00:00.000Z", { featuredLotIds: ["a-9", "a-4"] }),
      liveRow("b", "2026-11-26T12:00:00.000Z", { featuredLotIds: ["b-2"] }),
      liveRow("c", "2026-11-28T12:00:00.000Z", { homePinOrder: 1 }),
    ],
    lots: { a: openLots("a", 20), b: openLots("b", 20), c: openLots("c", 20) },
  }),
  "two live sales and a coming sale": () => ({
    rows: [
      liveRow("lead", "2026-11-25T12:00:00.000Z"),
      liveRow("other", "2026-11-26T12:00:00.000Z"),
      comingRow("n1", "2026-12-24T10:00:00.000Z"),
      comingRow("n2", "2027-01-25T10:00:00.000Z"),
    ],
    lots: {
      lead: openLots("lead", 20),
      other: openLots("other", 20),
      n1: openLots("n1", 6),
      n2: openLots("n2", 7),
    },
  }),
  "one live sale with no featured lots": () => ({
    rows: [liveRow("solo", "2026-11-25T12:00:00.000Z")],
    lots: { solo: openLots("solo", 30) },
  }),
  "one live sale with one featured lot": () => ({
    rows: [liveRow("solo", "2026-11-25T12:00:00.000Z", { featuredLotIds: ["solo-20"] })],
    lots: { solo: openLots("solo", 30) },
  }),
  "a featured lot that was withdrawn": () => ({
    rows: [liveRow("solo", "2026-11-25T12:00:00.000Z", { featuredLotIds: ["solo-0", "solo-5"] })],
    lots: {
      solo: openLots("solo", 30).map((lot) =>
        lot.id === "solo-0" ? { ...lot, status: "cancelled" as const } : lot,
      ),
    },
  }),
  "coming sales only": () => ({
    rows: [
      comingRow("n1", "2026-12-24T10:00:00.000Z"),
      comingRow("n2", "2027-01-25T10:00:00.000Z"),
    ],
    lots: { n1: openLots("n1", 12), n2: openLots("n2", 12) },
  }),
};

const block = (blocks: readonly PreviewBlock[], id: string) =>
  blocks.find((entry) => entry.id === id) as PreviewBlock;
const ids = (lots: readonly { id?: string; lotId?: string }[] | undefined) =>
  (lots ?? []).map((lot) => (lot.lotId ?? lot.id) as string);

describe("explainHomePage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    categories = DEPARTMENTS.map((d) => category(d.slug));
  });
  afterEach(() => {
    vi.useRealTimers();
    coverLots = [];
  });

  describe("lists the lots the public page renders, in order", () => {
    for (const [name, make] of Object.entries(fixtures)) {
      it(name, async () => {
        serve(make());
        const composition = await buildHomeComposition(NOW);
        const page = await getHomeData();
        const { blocks, state } = explainHomePage(composition, NOW);

        expect(state).toBe(page.homeState.state);
        expect(
          ids(block(blocks, "cover").saleRows.flatMap((row) => (row.lot ? [row.lot] : []))),
        ).toEqual(ids(page.cover.lots));
        expect(ids(blocks.find((b) => b.id === "wall")?.lots)).toEqual(
          (page.hang?.works ?? []).map((work) => work.lotId),
        );
        expect(
          blocks.find((b) => b.id === "alsoLive")?.saleRows.map((row) => row.saleId) ?? [],
        ).toEqual((page.alsoLive?.rows ?? []).map((row) => row.id));
        for (const key of ["bidNow", "highlights", "topLotsOfSale", "notableResults"] as const) {
          expect(ids(blocks.find((b) => b.id === key)?.lots)).toEqual(
            ids(page.sections[key]?.lots),
          );
        }
        expect(
          blocks.find((b) => b.id === "comingUp")?.saleRows.map((row) => row.saleId) ?? [],
        ).toEqual((page.sections.comingUp?.rows ?? []).map((row) => row.id));
        // Blocks follow the page: the cover, the wall or Also live, then the state's sections.
        expect(
          blocks.map((entry) => entry.id).filter((id) => id !== "wall" && id !== "alsoLive"),
        ).toEqual(["cover", ...page.homeState.sections]);
      });
    }
  });

  it("labels each lot with where it came from", async () => {
    serve(fixtures["three live sales with featured lots and a pin"]?.() as Fixture);
    const { blocks } = explainHomePage(await buildHomeComposition(NOW), NOW);
    const bidNow = block(blocks, "bidNow");
    const label = (lot: PreviewLot) => originLabel(lot.saleTitle, lot.origin);
    expect(bidNow.lots.map(label)).toEqual([
      "Sale c · catalogue order",
      "Sale a · featured #1",
      "Sale b · featured #1",
      "Sale c · catalogue order",
      "Sale a · featured #2",
      "Sale b · catalogue order",
      "Sale c · catalogue order",
      "Sale a · catalogue order",
    ]);
    // The pinned sale takes the first turn, and the turns line says so.
    expect(bidNow.sales.map((sale) => [sale.title, sale.turn, sale.pinned])).toEqual([
      ["Sale c", 1, 1],
      ["Sale a", 2, undefined],
      ["Sale b", 3, undefined],
    ]);
  });

  it("shows a pinned sale the 12 sales read missed, first in the turns", async () => {
    const fixture = fixtures["three live sales with featured lots and a pin"]?.() as Fixture;
    // The pin is read on its own, as when the sale sits past the 12 sales read.
    const pinnedRow = fixture.rows.find((row) => row.sale.homePinOrder != null) as SaleListRow;
    const rows = fixture.rows.filter((row) => row !== pinnedRow);
    serve({ ...fixture, rows }, [], [pinnedRow]);
    const { blocks } = explainHomePage(await buildHomeComposition(NOW), NOW);
    const turns = block(blocks, "bidNow").sales.map((sale) => [sale.title, sale.pinned]);
    expect(turns[0]).toEqual(["Sale c", 1]);
    expect(turns.filter(([title]) => title === "Sale c")).toHaveLength(1);
  });

  it("reads pin order in the hero and the lots turn order when pin 2 closes sooner", async () => {
    serve({
      rows: [
        liveRow("one", "2026-11-28T12:00:00.000Z", { homePinOrder: 1 }),
        liveRow("two", "2026-11-25T12:00:00.000Z", { homePinOrder: 2 }),
        liveRow("free", "2026-11-26T12:00:00.000Z"),
      ],
      lots: { one: openLots("one", 20), two: openLots("two", 20), free: openLots("free", 20) },
    });
    const composition = await buildHomeComposition(NOW);
    expect(composition.homeState.leadSaleId).toBe("one");
    const { blocks } = explainHomePage(composition, NOW);
    expect(
      block(blocks, "bidNow").sales.map((sale) => [sale.title, sale.turn, sale.pinned]),
    ).toEqual([
      ["Sale one", 1, 1],
      ["Sale two", 2, 2],
      ["Sale free", 3, undefined],
    ]);
  });

  it("names the department-balance pick, and the featured lot the cap left out", async () => {
    serve(fixtures["three live sales with featured lots and a pin"]?.() as Fixture);
    const composition = await buildHomeComposition(NOW);
    const pool = composition.trace.pool;
    expect(pool).not.toBeNull();
    const [first, second] = [...(pool?.taken.entries() ?? [])];
    // The pool's own trace says which pick passed over earlier lots; the preview only reads it.
    const taken = new Map(pool?.taken);
    taken.set(first?.[0] as string, {
      ...(first?.[1] as { saleId: string }),
      passedOverForBalance: true,
    });
    const traced = {
      ...composition,
      trace: {
        ...composition.trace,
        pool: {
          taken,
          leftOut: [
            {
              saleId: "a",
              lotId: "a-4",
              featuredRank: 2,
              reason: { kind: "departmentCap" as const, department: "watches-clocks" },
            },
          ],
        },
      },
    };
    const bidNow = block(explainHomePage(traced, NOW).blocks, "bidNow");
    expect(originLabel(bidNow.lots[0]?.saleTitle as string, bidNow.lots[0]?.origin as never)).toBe(
      `${bidNow.lots[0]?.saleTitle} · picked for department balance`,
    );
    expect(second).toBeDefined();
    const cap = bidNow.missing.find((entry) => entry.reason.kind === "departmentCap");
    expect(cap).toBeUndefined(); // a-4 is shown, so it is not missing
    const shortList = explainHomePage(
      {
        ...traced,
        sections: {
          ...traced.sections,
          bidNow: {
            ...(traced.sections.bidNow as NonNullable<typeof traced.sections.bidNow>),
            lots: (traced.sections.bidNow?.lots ?? []).filter((lot) => lot.id !== "a-4"),
          },
        },
      },
      NOW,
    );
    const missing = block(shortList.blocks, "bidNow").missing.find(
      (entry) => entry.reason.kind === "departmentCap",
    );
    expect(missing && missingLine(missing)).toBe(
      "Featured #2 was left out to keep departments balanced (3 watches-clocks already shown)",
    );
  });

  it("says why a featured lot is missing: withdrawn, and on the cover", async () => {
    const fixture = (fixtures["a featured lot that was withdrawn"] as () => Fixture)();
    serve(fixture);
    coverLots = [fixture.lots.solo?.[5] as Lot];
    const { blocks } = explainHomePage(await buildHomeComposition(NOW), NOW);
    const missing = [...block(blocks, "wall").missing, ...block(blocks, "bidNow").missing];
    expect(missing.map((entry) => missingLine(entry))).toContain(
      "Featured #1 cannot show: withdrawn",
    );
    // Featured #2 took the cover (the first featured lot that can show).
    expect(block(blocks, "cover").saleRows[0]?.lot?.origin).toEqual({ kind: "featured", rank: 2 });
  });

  it("explains the wall note when fewer than 2 featured lots can hang", async () => {
    serve(fixtures["one live sale with one featured lot"]?.() as Fixture);
    const { blocks } = explainHomePage(await buildHomeComposition(NOW), NOW);
    expect(block(blocks, "wall").note).toBe(
      "Featured lots lead the wall only when 2 or more can hang. This wall uses the top lots by bid.",
    );
    expect(block(blocks, "wall").lots.every((lot) => lot.origin.kind === "topByBid")).toBe(true);
  });

  it("names the picture source of each Coming up row", async () => {
    serve(fixtures["two live sales and a coming sale"]?.() as Fixture);
    const { blocks } = explainHomePage(await buildHomeComposition(NOW), NOW);
    const rows = block(blocks, "comingUp").saleRows;
    expect(rows).toHaveLength(2);
    expect(rows[0]?.picture).toMatch(
      /^Picture: lead lot, Lot 1 · Work n10 \(highest opening bid\)\.$/,
    );
  });

  it("puts a sale's warnings under the first block that names it", async () => {
    serve(fixtures["one live sale with no featured lots"]?.() as Fixture);
    const { blocks } = explainHomePage(await buildHomeComposition(NOW), NOW);
    const withWarnings = blocks.filter((entry) => entry.warnings.length > 0);
    expect(withWarnings.map((entry) => entry.id)).toEqual(["cover"]);
    expect(withWarnings[0]?.warnings[0]?.lines[0]).toMatch(/^No lots featured\./);
  });

  it("explains a sale behind the first 4 with its title and its place in the block", async () => {
    const ids5 = ["a", "b", "c", "d", "e"];
    serve({
      rows: ids5.map((id, index) =>
        liveRow(id, `2026-11-2${5 + index}T12:00:00.000Z`, {
          featuredLotIds: id === "e" ? ["e-3"] : [],
        }),
      ),
      lots: Object.fromEntries(ids5.map((id) => [id, openLots(id, 20)])),
    });
    const { blocks } = explainHomePage(await buildHomeComposition(NOW), NOW);
    const bidNow = block(blocks, "bidNow");
    const behind = bidNow.missing.find((entry) => entry.reason.kind === "saleNotReached");
    expect(behind?.saleTitle).toBe("Sale e");
    expect(behind && missingLine(behind)).toBe(
      "Sale e is 5th in turn order; only the first 4 sales give lots.",
    );
    // The sale is listed in the block (so its link shows) but takes no turn.
    expect(bidNow.sales.map((sale) => [sale.saleId, sale.behind ?? false])).toEqual([
      ["a", false],
      ["b", false],
      ["c", false],
      ["d", false],
      ["e", true],
    ]);
  });

  it("does not call an unpublished featured lot 'no longer in this sale'", async () => {
    const fixture = (fixtures["one live sale with no featured lots"] as () => Fixture)();
    const row = fixture.rows[0] as SaleListRow;
    fixture.rows[0] = { ...row, sale: { ...row.sale, featuredLotIds: ["solo-hidden"] } };
    serve(fixture);
    const { blocks } = explainHomePage(await buildHomeComposition(NOW), NOW);
    const text = blocks.flatMap((entry) => [
      ...entry.missing.map((missing) => missingLine(missing)),
      ...entry.warnings.flatMap((warning) => warning.lines),
    ]);
    expect(text.join("\n")).not.toMatch(/no longer in this sale/i);
    expect(text).toContain(
      "Featured #1 cannot show: not on the public browse read (removed, not published, or closed)",
    );
    // Said once: the sale's warnings do not repeat the lot.
    expect(text.filter((line) => line.includes("removed, not published, or closed"))).toHaveLength(
      1,
    );
  });

  it("reads a featured lot beyond the first 100 lots, so the preview never says it is too far down", async () => {
    const late = hangLot({
      id: "solo-late",
      saleId: "solo",
      status: "active",
      lotNumber: 400,
      title: "Late lot",
      images: ["/late.jpg"],
    });
    const base = (fixtures["one live sale with no featured lots"] as () => Fixture)();
    const row = base.rows[0] as SaleListRow;
    const big = {
      ...row,
      lotCount: 400,
      sale: { ...row.sale, featuredLotIds: ["solo-late", "solo-removed"] },
    };
    serve({ rows: [big], lots: base.lots });
    const bySale = fetchHomeLots.getMockImplementation();
    fetchHomeLots.mockImplementation(async (q) =>
      q.ids ? q.ids.flatMap((id) => (id === "solo-late" ? [late] : [])) : (bySale?.(q) ?? []),
    );
    const { blocks } = explainHomePage(await buildHomeComposition(NOW), NOW);
    const text = blocks.flatMap((entry) => [
      ...entry.missing.map((missing) => missingLine(missing)),
      ...entry.warnings.flatMap((warning) => warning.lines),
    ]);
    expect(text.join("\n")).not.toMatch(/too far down/i);
    // The lot the API returned is read; the one it did not is "removed, not published, or closed".
    expect(text).toContain(
      "Featured #2 cannot show: not on the public browse read (removed, not published, or closed)",
    );
    expect(text.join("\n")).not.toMatch(/Featured #1 cannot show/);
    expect(fetchHomeLots.mock.calls.filter(([q]) => q.ids)).toHaveLength(1);
  });

  it("says a featured lot could not be checked, not that it was removed, when the by-id read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const base = (fixtures["one live sale with no featured lots"] as () => Fixture)();
    const row = base.rows[0] as SaleListRow;
    const big = {
      ...row,
      lotCount: 400,
      sale: { ...row.sale, featuredLotIds: ["solo-late"] },
    };
    serve({ rows: [big], lots: base.lots });
    const bySale = fetchHomeLots.getMockImplementation();
    fetchHomeLots.mockImplementation(async (q) => {
      if (q.ids) throw new Error("boom");
      return bySale?.(q) ?? [];
    });
    const composition = await buildHomeComposition(NOW);
    expect([...composition.trace.reads.featuredReadFailed]).toEqual([row.sale.id]);
    const { blocks } = explainHomePage(composition, NOW);
    const text = blocks.flatMap((entry) => [
      ...entry.missing.map((missing) => missingLine(missing)),
      ...entry.warnings.flatMap((warning) => warning.lines),
    ]);
    expect(text).toContain("Featured #1 cannot show: could not be checked; Refresh");
    expect(text.join("\n")).not.toMatch(/removed, not published, or closed/);
  });

  it("labels a pick featured only when the pool's own trace says so", async () => {
    serve(fixtures["three live sales with featured lots and a pin"]?.() as Fixture);
    const composition = await buildHomeComposition(NOW);
    const taken = new Map(composition.trace.pool?.taken);
    for (const [lotId, take] of taken) taken.set(lotId, { ...take, featuredRank: undefined });
    const traced = {
      ...composition,
      trace: {
        ...composition.trace,
        pool: { ...(composition.trace.pool as NonNullable<typeof composition.trace.pool>), taken },
      },
    };
    const bidNow = block(explainHomePage(traced, NOW).blocks, "bidNow");
    expect(bidNow.lots.some((lot) => lot.origin.kind === "featured")).toBe(false);
  });

  it("lists every state's sections as shown or not shown", async () => {
    serve(fixtures["coming sales only"]?.() as Fixture);
    const { blocks } = explainHomePage(await buildHomeComposition(NOW), NOW);
    expect(block(blocks, "forYou").summary).toBe(
      "Shown to signed-in buyers, different for each person. Not previewed.",
    );
    for (const entry of blocks.filter((b) =>
      ["recentResults", "departments", "artists", "selling", "alerts", "fromLaxAndPress"].includes(
        b.id,
      ),
    )) {
      expect(entry.summary).toMatch(/^(Shown|Not shown: nothing to show)/);
    }
  });

  it("reports a failed sales read", async () => {
    fetchHomeSales.mockReset().mockRejectedValue(new Error("down"));
    fetchHomeLots.mockReset().mockResolvedValue([]);
    const preview = explainHomePage(await buildHomeComposition(NOW), NOW);
    expect(preview.salesReadFailed).toBe(true);
  });

  it("has a line for each reason a featured lot can be missing", () => {
    const base = { saleId: "s", saleTitle: "Winter Evening", lotId: "l", rank: 3 };
    const line = (reason: Parameters<typeof missingLine>[0]["reason"]) =>
      missingLine({ ...base, reason });
    expect(line({ kind: "claimed", by: "cover" })).toBe("Featured #3 is on the cover");
    expect(line({ kind: "claimed", by: "wall" })).toBe("Featured #3 is on the wall");
    expect(line({ kind: "rowTrim" })).toBe("Featured #3 was left out to make whole rows of 4");
    expect(line({ kind: "claimed", by: "lots" })).toBe("Featured #3 is in another lots section");
    expect(line({ kind: "notReached", limit: 8 })).toBe(
      "Featured #3 was not reached: this section holds at most 8 lots",
    );
    expect(line({ kind: "cannotShow", issue: "notInSale" })).toBe(
      "Featured #3 cannot show: not on the public browse read (removed, not published, or closed)",
    );
    expect(line({ kind: "saleNotReached", turn: 5 })).toBe(
      "Winter Evening is 5th in turn order; only the first 4 sales give lots.",
    );
    expect(line({ kind: "cannotShow", issue: "noPhoto" })).toBe(
      "Featured #3 cannot show: no photo",
    );
    expect(lotLine({ lotNumber: 12, title: "Harbour at First Light" })).toBe(
      "Lot 12 · Harbour at First Light",
    );
    for (const kind of ["catalogue", "balance", "topByBid", "coverPhoto", "soldPrice"] as const) {
      expect(originLabel("Winter Evening", { kind })).toMatch(/^Winter Evening · .+/);
    }
    expect(originLabel("Winter Evening", { kind: "featured", rank: 2 })).toBe(
      "Winter Evening · featured #2",
    );
  });
});
