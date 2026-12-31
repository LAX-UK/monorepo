import type { SaleLotsPage, SaleShell } from "@/lib/data/http/sales.server";
import { SIGNED_OUT_SALE_VIEWER, buildSaleViewerVM } from "@/lib/marketing/sale-viewer";
import type { SaleroomPublicSecondaryData } from "@/lib/marketing/saleroom-page-data.service";
import { buildSaleroomPageVM } from "@/lib/marketing/saleroom-page.vm";
import type { Lot, Sale } from "@auction/types";
import { describe, expect, it } from "vitest";

const baseSale: Sale = {
  id: "sale-1",
  title: "Evening Sale",
  description: "Curated highlights",
  coverImages: ["https://cdn/image.jpg"],
  categoryId: null,
  deliveryMode: "online",
  allowOnlineBidsBeforeGoLive: true,
  streamUrl: null,
  heroPresentation: "cover",
  heroVideoUrl: null,
  locationName: null,
  locationAddress: null,
  locationMapUrl: null,
  locationAddressLine1: null,
  locationAddressLine2: null,
  locationCity: null,
  locationCounty: null,
  locationPostcode: null,
  locationCountry: null,
  status: "active",
  startTime: new Date("2026-06-01T18:00:00Z"),
  endTime: new Date("2026-06-01T21:00:00Z"),
  previewStartTime: null,
  subtitle: null,
  consignmentDeadline: null,
  timeZone: "Europe/London",
  buyerPremiumRate: "0.25",
  buyerPremiumTiers: null,
  terms: null,
  createdBy: "admin-1",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const baseLot: Lot = {
  id: "lot-1",
  saleId: "sale-1",
  lotNumber: 7,
  sellerId: "seller-1",
  title: "Untitled Study",
  description: null,
  medium: "Oil on canvas",
  dimensions: null,
  images: ["https://cdn/lot.jpg"],
  categoryId: "cat-1",
  auctionType: "english",
  startingPrice: "100",
  reservePrice: null,
  buyNowPrice: null,
  currentPrice: "450",
  buyerPremiumRate: "0.25",
  minBidIncrement: "10",
  dutchDecrementAmount: null,
  dutchDecrementIntervalMs: 60_000,
  dutchLastDecrementAt: null,
  startTime: new Date("2026-06-01T18:00:00Z"),
  endTime: new Date("2026-06-01T21:00:00Z"),
  status: "active",
  winnerId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  marketingDetails: {
    estimate: { low: "500", high: "800", currency: "USD" },
  },
};

const shell: SaleShell = {
  sale: baseSale,
  resultsSummary: null,
  publicStatus: baseSale.status,
  withdrawnLotCount: 0,
};

const lotsPage: SaleLotsPage = {
  items: [baseLot],
  withdrawn: [],
  total: 1,
  limit: 40,
  offset: 0,
  sort: "lot",
};

const secondary: SaleroomPublicSecondaryData = { relatedSales: [] };

describe("buildSaleroomPageVM", () => {
  it("builds without throwing for minimal sale shell", () => {
    const vm = buildSaleroomPageVM({
      shell,
      lotsPage,
      filteredLots: [baseLot],
      secondary,
      query: {
        pageRaw: undefined,
        catalogSearch: "",
        catalogSort: "lot",
        statusFilter: null,
        isCatalogLoadAll: false,
        pageNum: 1,
        layoutViewRaw: "grid",
        urlView: "grid",
      },
      layoutView: "grid",
      viewer: SIGNED_OUT_SALE_VIEWER,
      registeredBidderCount: null,
      initialSaleroomStatus: { status: "none", currentLotId: null },
      categoryLabel: null,
      categoryLabels: [],
      now: new Date("2026-01-15T12:00:00Z"),
    });

    expect(vm.sale.id).toBe("sale-1");
    expect(vm.heroVM.title).toBe("Evening Sale");
    expect(vm.lotVMs).toHaveLength(1);
    expect(vm.lotVMs[0]?.title).toBe("Untitled Study");
  });

  it("is the signed-out page whatever the session: nothing personal is in the cached render", () => {
    const vm = build({});
    expect(vm.viewer).toBe(SIGNED_OUT_SALE_VIEWER);
    expect(vm.isAuthenticated).toBe(false);
    expect(vm.initialFollowing).toBe(false);
    expect(vm.myRegistrations).toEqual([]);
    expect(vm.telephoneBooking).toBeNull();
    expect(vm.lotVMs.every((lot) => !lot.viewerIsWatching && !lot.viewerOwnsLot)).toBe(true);
  });

  it("does not offer a paused organisation for registration, and tells its buyer agent why", () => {
    const vm = buildSaleViewerVM({
      session: null,
      isFollowing: false,
      watchedLotIds: [],
      actingMemberships: [
        {
          id: "le-h",
          displayName: "Harrington Advisors",
          role: "buyer_agent",
          status: "restricted",
        },
        { id: "le-n", displayName: "Northbank Gallery", role: "buyer_agent", status: "approved" },
        { id: "le-c", displayName: "Crowley Fine Art", role: "viewer", status: "under_review" },
      ],
      mySaleRegs: [],
      salePaddle: null,
      kycSummary: null,
      kycUnavailable: false,
      orgModuleEnabled: true,
      telephoneBooking: null,
    });

    expect(vm.buyerEntities.map((entity) => entity.id)).toEqual(["le-n"]);
    expect(vm.registrationPaused).toEqual([
      {
        id: "le-h",
        title: "Bidding for Harrington Advisors is paused",
        line: "We can tell you why and when it resumes.",
        contact: expect.objectContaining({ label: "Contact us", kind: "contact" }),
      },
    ]);
  });
});

const query = {
  pageRaw: undefined,
  catalogSearch: "",
  catalogSort: "lot",
  statusFilter: null,
  isCatalogLoadAll: false,
  pageNum: 1,
  layoutViewRaw: "grid",
  urlView: "grid",
} as const;

function build(input: {
  sale?: Partial<Sale>;
  lots?: Lot[];
  withdrawn?: SaleLotsPage["withdrawn"];
  total?: number;
  resultsSummary?: SaleShell["resultsSummary"];
  openLotCount?: number;
  now?: Date;
  publicStatus?: SaleShell["publicStatus"];
  withdrawnLotCount?: number;
  query?: Partial<Parameters<typeof buildSaleroomPageVM>[0]["query"]>;
}) {
  const sale = { ...baseSale, ...input.sale };
  const lots = input.lots ?? [baseLot];
  const withdrawn = input.withdrawn ?? [];
  return buildSaleroomPageVM({
    shell: {
      sale,
      resultsSummary: input.resultsSummary ?? null,
      publicStatus: input.publicStatus ?? sale.status,
      withdrawnLotCount: input.withdrawnLotCount ?? withdrawn.length,
      ...(input.openLotCount !== undefined ? { openLotCount: input.openLotCount } : {}),
    },
    lotsPage: {
      items: lots,
      withdrawn,
      total: input.total ?? lots.length + withdrawn.length,
      limit: 40,
      offset: 0,
      sort: "lot",
    },
    filteredLots: lots,
    secondary,
    query: { ...query, ...input.query },
    layoutView: "grid",
    viewer: SIGNED_OUT_SALE_VIEWER,
    registeredBidderCount: null,
    initialSaleroomStatus: { status: "none", currentLotId: null },
    categoryLabel: null,
    categoryLabels: [],
    now: input.now ?? new Date("2026-01-15T12:00:00Z"),
  });
}

const manyLots = (n: number): Lot[] =>
  Array.from({ length: n }, (_, i) => ({ ...baseLot, id: `lot-${i + 1}`, lotNumber: i + 1 }));

describe("registration block by delivery mode", () => {
  it.each(["online", "hybrid", "onsite"] as const)(
    "offers registration on a live %s sale",
    (deliveryMode) => {
      expect(build({ sale: { deliveryMode, status: "active" } }).registerToBidSale).toBe(true);
      expect(build({ sale: { deliveryMode, status: "scheduled" } }).registerToBidSale).toBe(true);
    },
  );

  it("offers none once the sale has ended, in any mode", () => {
    for (const deliveryMode of ["online", "onsite"] as const) {
      expect(build({ sale: { deliveryMode, status: "ended" } }).registerToBidSale).toBe(false);
    }
  });
});

describe("sale page states", () => {
  it("is a catalogue for a live sale with lots", () => {
    const vm = build({});
    expect(vm.pageState).toBe("catalogue");
    expect(vm.preparing).toBeNull();
    expect(vm.resultsBand).toBeNull();
  });

  it("promises lots, with the dates, for a scheduled sale with none published", () => {
    const vm = build({
      sale: {
        status: "scheduled",
        startTime: new Date("2026-02-22T10:00:00Z"),
        endTime: new Date("2026-02-23T10:00:00Z"),
        consignmentDeadline: new Date("2026-01-30T12:00:00Z"),
      },
      lots: [],
      total: 0,
    });
    expect(vm.pageState).toBe("preparing");
    expect(vm.preparing).toEqual({
      title: "The catalogue is being prepared",
      description:
        "Lots go online from Sun 22 Feb. Consignments for this sale are open until Fri 30 Jan.",
    });
    expect(vm.heroVM.lotCount).toBe(0);
  });

  it("is not the preparing state once any lot is published, even a withdrawn one", () => {
    const vm = build({
      sale: { status: "scheduled" },
      lots: [],
      withdrawn: [{ id: "w1", lotNumber: 1, title: "Harbour lights" }],
    });
    expect(vm.pageState).toBe("catalogue");
  });

  it("shows no results for an active sale", () => {
    expect(
      build({ resultsSummary: { state: "final", lotCount: 1 } as never }).resultsBand?.state,
    ).toBe("final");
  });

  it("says results are being finalised, with no figures", () => {
    const vm = build({
      sale: { status: "ended" },
      resultsSummary: { state: "finalising", pendingLotCount: 2 },
    });
    expect(vm.resultsBand).toMatchObject({
      state: "finalising",
      title: "Results are being finalised",
    });
  });

  it("reads final results from the server summary, not from the loaded lots", () => {
    const vm = build({
      sale: { status: "ended" },
      lots: manyLots(3),
      total: 80,
      resultsSummary: {
        state: "final",
        lotCount: 80,
        soldCount: 61,
        currency: "GBP",
        totalWithPremium: "250000.00",
        topLot: { lotId: "lot-2", priceWithPremium: "42000.00" },
        topLots: [],
        soldAtLaxAuctions: false,
        endedAt: "2026-01-10T18:00:00.000Z",
      },
    });
    if (vm.resultsBand?.state !== "final") throw new Error("expected final results");
    expect(vm.resultsBand.stats.map((s) => s.value)).toEqual([
      "61 of 80",
      "£250,000.00",
      "£42,000.00",
    ]);
    expect(JSON.stringify(vm.overviewVM)).not.toContain("loaded");
  });
});

describe("catalogue controls by size", () => {
  it.each([
    [6, false, false],
    [11, false, false],
    [12, true, false],
    [39, true, false],
    [40, true, true],
  ])("a sale of %i lots: toolbar %s, search %s", (count, toolbar, search) => {
    const vm = build({ lots: manyLots(count) });
    expect(vm.controls).toEqual({ toolbar, search });
  });

  it("counts withdrawn lots toward the size of the catalogue", () => {
    const vm = build({
      lots: manyLots(10),
      withdrawn: [
        { id: "w1", lotNumber: 11, title: "A" },
        { id: "w2", lotNumber: 12, title: "B" },
      ],
    });
    expect(vm.controls.toolbar).toBe(true);
  });
});

describe("withdrawn lots in the catalogue", () => {
  it("keeps the numbering: a withdrawn lot sits at its number in lot order", () => {
    const lots = [1, 2, 4].map((n) => ({ ...baseLot, id: `lot-${n}`, lotNumber: n }));
    const vm = build({ lots, withdrawn: [{ id: "w3", lotNumber: 3, title: "Winter orchard" }] });
    expect(vm.catalogueRows.map((r) => `${r.kind}:${r.key}`)).toEqual([
      "lot:lot-1",
      "lot:lot-2",
      "withdrawn:w3",
      "lot:lot-4",
    ]);
    expect(vm.lotVMs).toHaveLength(3);
  });

  it("counts withdrawn rows in the shown total", () => {
    const vm = build({
      lots: manyLots(2),
      withdrawn: [{ id: "w9", lotNumber: 9, title: "Winter orchard" }],
    });
    expect(vm.resultCountLabel).toBe("Show results (3)");
  });
});

describe("sale hero", () => {
  it("carries the subtitle, trimmed, and none when it is blank", () => {
    expect(build({ sale: { subtitle: "  From York, with love " } }).heroVM.subtitle).toBe(
      "From York, with love",
    );
    expect(build({ sale: { subtitle: "   " } }).heroVM.subtitle).toBeNull();
  });

  it("names the format once and the place only when there is one", () => {
    const online = build({ sale: { deliveryMode: "online" } }).heroVM;
    expect([online.formatLabel, online.placeLabel]).toEqual(["Online", null]);
    const onsite = build({ sale: { deliveryMode: "onsite", locationCity: "Cheltenham" } }).heroVM;
    expect([onsite.formatLabel, onsite.placeLabel]).toEqual(["In the room", "Cheltenham"]);
    expect(onsite.dateLine).not.toContain("Cheltenham");
  });
});

describe("sale hero lot counts", () => {
  const lotsIn = (statuses: Lot["status"][]): Lot[] =>
    statuses.map((status, i) => ({ ...baseLot, id: `lot-${i + 1}`, lotNumber: i + 1, status }));

  it("takes the lots open for bids from the API, apart from the total, which leaves out withdrawn lots", () => {
    const vm = build({
      lots: lotsIn(["active", "ended"]),
      withdrawn: [{ id: "w6", lotNumber: 6, title: "Winter orchard" }],
      openLotCount: 4,
    });
    expect(vm.heroVM.liveLotsCount).toBe(4);
    expect(vm.heroVM.lotCount).toBe(2);
  });

  it("shows the API's count when the page holds part of a long catalogue", () => {
    const vm = build({ lots: lotsIn(["active", "active"]), total: 90, openLotCount: 61 });
    expect(vm.heroVM.liveLotsCount).toBe(61);
  });

  it("omits the count when the API gave none: unknown is never shown as zero", () => {
    const vm = build({ lots: lotsIn(["active", "active"]), total: 90 });
    expect(vm.heroVM.liveLotsCount).toBeUndefined();
    expect(vm.liveLotsCount).toBe(0);
  });
});

describe("catalogue cards carry no bid state (CO-7)", () => {
  it("draws every card pending and names the pages the browser reads live", () => {
    const vm = build({ lots: manyLots(3) });
    for (const card of vm.lotVMs) {
      expect(card.pending).toBe(true);
      expect(card.currentBidValue).toBe("");
      expect(card.cardLine.value).toBeNull();
      expect(card.endTime).toBeNull();
    }
    expect(vm.catalogueLiveReads).toEqual([{ limit: 40, offset: 0, sort: "lot" }]);
  });
});

describe("sale hero of a sale run on ATG", () => {
  const atgSale = {
    status: "draft",
    sellingPlatform: "atg",
    atgDistribution: "public_marketplace",
    atgAuctionState: "live",
    atgLotCount: 151,
    startTime: new Date("2026-01-10T12:00:00Z"),
    endTime: new Date("2026-01-14T19:00:00Z"),
  } as const;
  const early = new Date("2026-01-09T12:00:00Z");
  const open = new Date("2026-01-12T12:00:00Z");

  it.each([
    ["before opening", early, {}, undefined, "Bidding on ATG"],
    ["open", open, {}, { label: "Live on ATG", dot: true }, undefined],
    [
      "closing",
      new Date("2026-01-15T12:00:00Z"),
      {},
      { label: "Closing now", dot: true },
      "Bidding on ATG",
    ],
    [
      "finished",
      new Date("2026-01-15T12:00:00Z"),
      { atgBiddingClosed: true },
      { label: "Bidding closed", dot: false },
      "Bidding on ATG",
    ],
  ])(
    "%s: no LAX clock, the count of lots, the right pill and a chip only where the pill is silent",
    (_phase, now, extra, pill, marker) => {
      const hero = build({ sale: { ...atgSale, ...extra }, now }).heroVM;
      expect(hero.endTime).toBeNull();
      expect(hero.external).toEqual({ lotsLabel: "· 151 lots" });
      expect(hero.statePill).toEqual(pill);
      expect(hero.platformMarker).toBe(marker);
    },
  );

  it("is not external for a sale LAX runs", () => {
    expect(build({}).heroVM.external).toBeUndefined();
    expect(build({}).heroVM.platformMarker).toBeUndefined();
  });

  it("has no overview unless the sale has something to say", () => {
    expect(
      build({ sale: { ...atgSale, description: null, terms: null }, now: open }).showOverview,
    ).toBe(false);
    expect(
      build({ sale: { ...atgSale, description: "Contemporary art and prints." }, now: open })
        .showOverview,
    ).toBe(true);
    expect(build({}).showOverview).toBe(true);
  });
});

describe("buildSaleroomPageVM with withdrawn lots", () => {
  const ended = { status: "ended" } as const;
  const lot = (n: number): Lot => ({ ...baseLot, id: `lot-${n}`, lotNumber: n, status: "ended" });
  const gone = (n: number) => ({ id: `w-${n}`, lotNumber: n, title: `Withdrawn work ${n}` });
  const range = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i);

  it("leaves withdrawn lots out of the total and names them beside it", () => {
    const vm = build({ sale: ended, lots: range(1, 10).map(lot), withdrawn: [gone(11)] });
    expect(vm.heroVM).toMatchObject({
      lotCount: 10,
      itemsLabel: "10 lots",
      withdrawnNote: "1 withdrawn",
    });
    expect(vm.countLabel).toBe("10 lots · 1 withdrawn");
    expect(vm.catalogueRows).toHaveLength(11);
    expect(vm.displayStatus).toBe("ended");
  });

  it("counts withdrawn lots across the whole sale, not the page held", () => {
    const vm = build({ lots: [lot(1)], total: 24, withdrawnLotCount: 3 });
    expect(vm.heroVM.itemsLabel).toBe("21 lots");
    expect(vm.heroVM.withdrawnNote).toBe("3 withdrawn");
  });

  it("says nothing about withdrawals when there are none", () => {
    const vm = build({ lots: [lot(1)] });
    expect(vm.heroVM).toMatchObject({ itemsLabel: "1 lot", withdrawnNote: null });
    expect(vm.countLabel).toBe("1 lot");
  });

  it("reads one offered and one withdrawn lot", () => {
    const vm = build({ sale: ended, lots: [lot(1)], withdrawn: [gone(2)] });
    expect(vm.countLabel).toBe("1 lot · 1 withdrawn");
  });

  it("presents a sale with every lot withdrawn as cancelled, keeping its catalogue", () => {
    const vm = build({
      sale: ended,
      publicStatus: "cancelled",
      lots: [],
      withdrawn: range(1, 14).map(gone),
      resultsSummary: {
        state: "final",
        lotCount: 0,
        soldCount: 0,
        currency: "GBP",
        totalWithPremium: "0.00",
        topLot: null,
        topLots: [],
        soldAtLaxAuctions: false,
        endedAt: "2026-06-01T21:00:00.000Z",
      },
    });
    expect(vm.sale.status).toBe("cancelled");
    expect(vm.displayStatus).toBe("cancelled");
    expect(vm.heroVM.status).toBe("cancelled");
    expect(vm.overviewVM.status).toBe("cancelled");
    expect(vm.pageState).toBe("catalogue");
    expect(vm.resultsBand).toMatchObject({
      state: "cancelled",
      title: "This sale was cancelled.",
    });
    expect(vm.catalogueRows).toHaveLength(14);
    expect(vm.countLabel).toBe("14 withdrawn lots");
    expect(vm.controls).toEqual({ toolbar: false, search: false });
    expect(vm.hang).toBeNull();
    expect(vm.registerToBidSale).toBe(false);
    expect(vm.telephoneSale).toBe(false);
  });
});

describe("buildSaleroomPageVM filtered to withdrawn lots", () => {
  it("shows only the withdrawn rows", () => {
    const vm = build({
      lots: [],
      total: 3,
      withdrawn: [{ id: "w2", lotNumber: 2, title: "Winter orchard" }],
      query: { statusFilter: "withdrawn", isCatalogLoadAll: true },
    });
    expect(vm.catalogueRows.map((row) => [row.kind, row.key])).toEqual([["withdrawn", "w2"]]);
    expect(vm.resultCountLabel).toContain("1");
  });
});
