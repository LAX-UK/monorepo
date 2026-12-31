import type { Lot, Sale, StaffRoles } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { SaleListReadService } from "./sale-list-read.service.js";

const sale = (id: string): Sale =>
  ({
    id,
    title: `Sale ${id}`,
    status: "active",
    coverImages: ["cover-1"],
  }) as Sale;

const lotRow = (id: string, saleId: string): Lot =>
  ({
    id,
    saleId,
    title: `Lot ${id}`,
    status: "active",
    images: [`img-${id}`],
  }) as Lot;

describe("SaleListReadService", () => {
  it("returns preview lots and counts without loading all lots per sale", async () => {
    const saleRepo = {
      list: vi.fn(async () => [sale("s1"), sale("s2")]),
    };
    const lotRepo = {
      countLotsBySaleIds: vi.fn(async (ids: string[]) => {
        const map = new Map<string, number>();
        for (const id of ids) map.set(id, id === "s1" ? 12 : 3);
        return map;
      }),
      findPreviewLotsBySaleIds: vi.fn(async (ids: string[], limit: number) => {
        return ids.flatMap((saleId) =>
          Array.from({ length: limit }, (_, i) => lotRow(`${saleId}-lot-${i + 1}`, saleId)),
        );
      }),
    };
    const resolveManyUnique = vi.fn(async (keys: string[]) => {
      const map = new Map<string, string>();
      for (const key of keys) map.set(key, key);
      return map;
    });
    const lookupByKeys = vi.fn(async () => new Map());
    const enricher = {
      lookupByKeys,
      buildGalleryImages: vi.fn(async () => []),
      buildGalleryImagesWithLookup: vi.fn(async () => []),
    };

    const svc = new SaleListReadService(
      saleRepo as never,
      lotRepo as never,
      { resolveManyUnique } as never,
      enricher as never,
    );

    const { data } = await svc.listForPublicApi({ limit: 20, offset: 0 });

    expect(lotRepo.countLotsBySaleIds).toHaveBeenCalledWith(["s1", "s2"], { publicOnly: true });
    expect(lotRepo.findPreviewLotsBySaleIds).toHaveBeenCalledWith(["s1", "s2"], 4, {
      publicOnly: true,
    });
    expect(data[0]?.lotCount).toBe(12);
    expect(data[0]?.previewLots).toHaveLength(4);
    expect(resolveManyUnique).toHaveBeenCalledTimes(1);
  });
});

describe("SaleListReadService sales cancelled by withdrawal", () => {
  async function filterFor(
    filter: { excludeTestSales?: boolean },
    viewer?: { role: string; staffRoles: ["cataloguer"] },
  ) {
    const saleRepo = { list: vi.fn(async () => []) };
    const svc = new SaleListReadService(saleRepo as never, {} as never, {} as never, {} as never);
    await svc.listForPublicApi({ limit: 20, offset: 0, ...filter }, viewer);
    return saleRepo.list.mock.calls[0]?.at(0);
  }
  const staff = { role: "staff", staffRoles: ["cataloguer" as const] as ["cataloguer"] };

  it("leaves them out of public lists", async () => {
    expect(await filterFor({})).toMatchObject({ excludeCancelledByWithdrawal: true });
  });

  it("leaves them out of a staff read of real results", async () => {
    expect(await filterFor({ excludeTestSales: true }, staff)).toMatchObject({
      excludeCancelledByWithdrawal: true,
    });
  });

  it("keeps them in staff lists", async () => {
    expect(await filterFor({}, staff)).not.toHaveProperty("excludeCancelledByWithdrawal");
  });
});

describe("SaleListReadService results summaries", () => {
  it("attaches the summary of each visible sale and null when it has none", async () => {
    const ended = { ...sale("s-ended"), status: "ended" } as Sale;
    const saleRepo = { list: vi.fn(async () => [ended, sale("s-live")]) };
    const lotRepo = {
      countLotsBySaleIds: vi.fn(async () => new Map<string, number>()),
      findPreviewLotsBySaleIds: vi.fn(async () => []),
    };
    const summary = {
      state: "final" as const,
      lotCount: 10,
      soldCount: 8,
      currency: "GBP",
      totalWithPremium: "12000.00",
      topLot: null,
      topLots: [],
      soldAtLaxAuctions: false,
      endedAt: "2026-10-31T18:00:00.000Z",
    };
    const summarise = vi.fn(async () => new Map([["s-ended", summary]]));
    const svc = new SaleListReadService(
      saleRepo as never,
      lotRepo as never,
      { resolveManyUnique: vi.fn(async () => new Map()) } as never,
      {
        lookupByKeys: vi.fn(async () => new Map()),
        buildGalleryImages: vi.fn(async () => []),
        buildGalleryImagesWithLookup: vi.fn(async () => []),
      } as never,
      null,
      { summarise },
    );

    const { data } = await svc.listForPublicApi({ limit: 20, offset: 0, status: "ended" });

    expect(summarise).toHaveBeenCalledTimes(1);
    expect(data.map((row) => [row.sale.id, row.resultsSummary])).toEqual([
      ["s-ended", summary],
      ["s-live", null],
    ]);
  });
});

describe("SaleListReadService ATG-owned drafts", () => {
  function atgListService(distribution: "public_marketplace" | "private_test") {
    const atgDraft = { ...sale("s-atg"), status: "draft" } as Sale;
    const plainDraft = { ...sale("s-draft"), status: "draft" } as Sale;
    const saleRepo = { list: vi.fn(async () => [sale("s1"), atgDraft, plainDraft]) };
    const lotRepo = {
      countLotsBySaleIds: vi.fn(async () => new Map<string, number>()),
      findPreviewLotsBySaleIds: vi.fn(async () => [
        { ...lotRow("l-atg", "s-atg"), status: "draft" } as Lot,
      ]),
    };
    const getSaleOwnerships = vi.fn(
      async () =>
        new Map([
          [
            "s-atg",
            {
              saleStatus: "draft" as const,
              atgRemoteStatus: "published" as const,
              atgLinked: true,
              atgSoldLotCount: 0,
              atgLotCount: 0,
              atgEndedLotCount: 0,
              sellingPlatform: "atg" as const,
              atgDistribution: distribution,
              saleStartTime: "2026-12-01T10:00:00.000Z",
              saleEndTime: "2026-12-20T10:00:00.000Z",
            },
          ],
        ]),
    );
    const svc = new SaleListReadService(
      saleRepo as never,
      lotRepo as never,
      { resolveManyUnique: vi.fn(async () => new Map()) } as never,
      {
        lookupByKeys: vi.fn(async () => new Map()),
        buildGalleryImages: vi.fn(async () => []),
        buildGalleryImagesWithLookup: vi.fn(async () => []),
      } as never,
      { getSaleOwnerships, getLotResults: vi.fn(async () => new Map()) },
    );
    return { svc, saleRepo, getSaleOwnerships };
  }

  it("includes publicly listed ATG-owned drafts with one batched ownership lookup", async () => {
    const { svc, saleRepo, getSaleOwnerships } = atgListService("public_marketplace");

    const { data } = await svc.listForPublicApi({
      limit: 20,
      offset: 0,
      statuses: ["scheduled", "active"],
    });

    expect(saleRepo.list).toHaveBeenCalledWith(
      expect.objectContaining({ statuses: ["scheduled", "active"], includeAtgOwnedDrafts: true }),
    );
    expect(getSaleOwnerships).toHaveBeenCalledTimes(1);
    expect(getSaleOwnerships).toHaveBeenCalledWith(["s-atg", "s-draft"]);
    expect(data.map((row) => row.sale.id)).toEqual(["s1", "s-atg"]);
    expect(data[1]?.sale.sellingPlatform).toBe("atg");
    expect(data[1]?.previewLots.map((l) => l.id)).toEqual(["l-atg"]);
  });

  it("excludes draft sales, including private-test ATG drafts, from the public list", async () => {
    const { svc } = atgListService("private_test");

    const { data } = await svc.listForPublicApi({ limit: 20, offset: 0 });

    expect(data.map((row) => row.sale.id)).toEqual(["s1"]);
  });

  it("returns published and active sales", async () => {
    const saleRepo = { list: vi.fn(async () => [sale("s1")]) };
    const lotRepo = {
      countLotsBySaleIds: vi.fn(async () => new Map<string, number>()),
      findPreviewLotsBySaleIds: vi.fn(async () => []),
    };
    const svc = new SaleListReadService(
      saleRepo as never,
      lotRepo as never,
      { resolveManyUnique: vi.fn(async () => new Map()) } as never,
      {
        lookupByKeys: vi.fn(async () => new Map()),
        buildGalleryImages: vi.fn(async () => []),
        buildGalleryImagesWithLookup: vi.fn(async () => []),
      } as never,
    );

    const { data } = await svc.listForPublicApi({ limit: 20, offset: 0 });

    expect(data.map((row) => row.sale.id)).toEqual(["s1"]);
  });
});

describe("SaleListReadService pinned sales", () => {
  const withPinned = (status: "active" | "draft" | "cancelled") => {
    const saleRepo = { list: vi.fn(async () => [{ ...sale("s1"), status }]) };
    const lotRepo = {
      countLotsBySaleIds: vi.fn(async () => new Map<string, number>()),
      findPreviewLotsBySaleIds: vi.fn(async () => []),
    };
    const svc = new SaleListReadService(
      saleRepo as never,
      lotRepo as never,
      { resolveManyUnique: vi.fn(async () => new Map()) } as never,
      {
        lookupByKeys: vi.fn(async () => new Map()),
        buildGalleryImages: vi.fn(async () => []),
        buildGalleryImagesWithLookup: vi.fn(async () => []),
      } as never,
    );
    return { svc, saleRepo };
  };

  it("hands the pinned filter to the list and keeps test sales out for the public", async () => {
    const { svc, saleRepo } = withPinned("active");
    await svc.listForPublicApi({ pinnedOnly: true, limit: 3, offset: 0 });
    expect(saleRepo.list).toHaveBeenCalledWith(
      expect.objectContaining({
        pinnedOnly: true,
        excludeTestSales: true,
        statuses: expect.not.arrayContaining(["draft", "cancelled"]),
      }),
    );
  });

  it("does not offer a pinned draft or cancelled sale to the public, even if asked", async () => {
    const { svc, saleRepo } = withPinned("draft");
    const { data } = await svc.listForPublicApi({
      pinnedOnly: true,
      statuses: ["draft", "cancelled"],
      limit: 3,
      offset: 0,
    });
    // No status is left to show, so nothing is read: an empty list must not mean "any status".
    expect(data).toEqual([]);
    expect(saleRepo.list).not.toHaveBeenCalled();
  });

  it("drops a sale the public may not see, whatever the repository returned", async () => {
    const { svc } = withPinned("draft");
    const { data } = await svc.listForPublicApi({ pinnedOnly: true, limit: 3, offset: 0 });
    expect(data).toEqual([]);
  });
});

describe("SaleListReadService title search", () => {
  const build = () => {
    const saleRepo = { list: vi.fn(async () => [sale("s1")]) };
    const lotRepo = {
      countLotsBySaleIds: vi.fn(async () => new Map<string, number>()),
      findPreviewLotsBySaleIds: vi.fn(async () => []),
    };
    const svc = new SaleListReadService(
      saleRepo as never,
      lotRepo as never,
      { resolveManyUnique: vi.fn(async () => new Map()) } as never,
      {
        lookupByKeys: vi.fn(async () => new Map()),
        buildGalleryImages: vi.fn(async () => []),
        buildGalleryImagesWithLookup: vi.fn(async () => []),
      } as never,
    );
    return { svc, saleRepo };
  };

  it("passes the text on and keeps test sales out for the public", async () => {
    const { svc, saleRepo } = build();

    await svc.listForPublicApi({ q: "winter", limit: 3, offset: 0 });

    expect(saleRepo.list).toHaveBeenCalledWith(
      expect.objectContaining({ q: "winter", excludeTestSales: true }),
    );
  });

  it("lets only staff search the ATG ids and department, the public search is the title", async () => {
    const { svc, saleRepo } = build();

    await svc.listForPublicApi({ q: "rolex", limit: 3, offset: 0 });
    expect(saleRepo.list).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ searchStaffFields: true }),
    );

    await svc.listForPublicApi(
      { q: "rolex", limit: 3, offset: 0 },
      { role: "staff", staffRoles: ["cataloguer"] },
    );
    expect(saleRepo.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: "rolex", searchStaffFields: true }),
    );
  });

  it("lets only staff filter by the staff state, which includes drafts", async () => {
    const { svc, saleRepo } = build();
    const staffState = { bucket: "draft" as const, now: new Date("2026-12-13T18:00:00Z") };

    await svc.listForPublicApi({ staffState, limit: 3, offset: 0 });
    expect(saleRepo.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ staffState: undefined }),
    );

    await svc.listForPublicApi(
      { staffState, limit: 3, offset: 0 },
      { role: "staff", staffRoles: ["cataloguer"] },
    );
    expect(saleRepo.list).toHaveBeenLastCalledWith(expect.objectContaining({ staffState }));
  });

  it("lets only staff list exactly the sales they name", async () => {
    const { svc, saleRepo } = build();
    const saleIds = ["11111111-1111-4111-8111-111111111111"];

    await svc.listForPublicApi({ saleIds, limit: 3, offset: 0 });
    expect(saleRepo.list).toHaveBeenLastCalledWith(expect.objectContaining({ saleIds: undefined }));

    await svc.listForPublicApi(
      { saleIds, limit: 3, offset: 0 },
      { role: "staff", staffRoles: ["cataloguer"] },
    );
    expect(saleRepo.list).toHaveBeenLastCalledWith(expect.objectContaining({ saleIds }));
  });

  it("does not offer a hidden sale status to the public, whatever the text", async () => {
    const { svc, saleRepo } = build();

    const { data } = await svc.listForPublicApi({
      q: "winter",
      status: "draft",
      limit: 3,
      offset: 0,
    });

    expect(data).toEqual([]);
    expect(saleRepo.list).not.toHaveBeenCalled();
  });
});

describe("SaleListReadService preview lots with an open result", () => {
  // Lot 1 defaulted and was re-awarded to the next bidder, who has not paid yet: the row holds the
  // new buyer and the offer price, but the result is still open.
  const pending = {
    ...lotRow("l-pending", "s-ended"),
    status: "ended",
    startingPrice: "100.00",
    currentPrice: "900.00",
    winnerId: "next-bidder",
    buyerLegalEntityId: "next-account",
  } as Lot;
  const sold = {
    ...lotRow("l-sold", "s-ended"),
    status: "ended",
    startingPrice: "100.00",
    currentPrice: "500.00",
    winnerId: "buyer",
    buyerLegalEntityId: "buyer-account",
  } as Lot;
  const serviceWith = (pendingAmong: (ids: string[]) => Promise<Set<string>>) =>
    new SaleListReadService(
      { list: vi.fn(async () => [{ ...sale("s-ended"), status: "ended" } as Sale]) } as never,
      {
        countLotsBySaleIds: vi.fn(async () => new Map([["s-ended", 2]])),
        findPreviewLotsBySaleIds: vi.fn(async () => [pending, sold]),
      } as never,
      { resolveManyUnique: vi.fn(async () => new Map()) } as never,
      {
        lookupByKeys: vi.fn(async () => new Map()),
        buildGalleryImages: vi.fn(async () => []),
        buildGalleryImagesWithLookup: vi.fn(async () => []),
      } as never,
      null,
      null,
      { pendingAmong: vi.fn(pendingAmong) },
    );

  it("shows the public an open result as ended, with no buyer and no price", async () => {
    const pendingAmong = vi.fn(async () => new Set(["l-pending"]));
    const { data } = await serviceWith(pendingAmong).listForPublicApi({ limit: 20, offset: 0 });
    const [first, second] = data[0]?.previewLots ?? [];
    expect(pendingAmong).toHaveBeenCalledWith(["l-pending", "l-sold"]);
    expect(first).toMatchObject({
      id: "l-pending",
      currentPrice: "100.00",
      hasWinner: false,
      resultPending: true,
    });
    expect(second).toMatchObject({ id: "l-sold", currentPrice: "500.00", hasWinner: true });
    expect(second).not.toHaveProperty("resultPending");
  });

  it("shows staff the real buyer and price without asking which results are open", async () => {
    const pendingAmong = vi.fn(async () => new Set(["l-pending"]));
    const { data } = await serviceWith(pendingAmong).listForPublicApi(
      { limit: 20, offset: 0 },
      { role: "staff", staffRoles: ["cataloguer"] },
    );
    expect(pendingAmong).not.toHaveBeenCalled();
    expect(data[0]?.previewLots[0]).toMatchObject({ currentPrice: "900.00", hasWinner: true });
  });
});

describe("SaleListReadService sold preview lots", () => {
  it("prices a sold, invoiced preview lot from its invoice, in one read", async () => {
    const ended = { ...sale("s1"), status: "ended", buyerPremiumRate: "0.25" } as Sale;
    const sold = {
      ...lotRow("sold", "s1"),
      status: "ended",
      winnerId: "buyer",
      currentPrice: "1000.00",
      buyerPremiumRate: null,
    } as Lot;
    const lotRepo = {
      countLotsBySaleIds: vi.fn(async () => new Map<string, number>()),
      findPreviewLotsBySaleIds: vi.fn(async () => [sold, lotRow("live", "s1")]),
    };
    const invoices = {
      findInvoicedSalePrices: vi.fn(
        async () =>
          new Map([
            ["sold", { hammerPence: 100_000, premiumPence: 20_000, pricingPolicyId: null }],
          ]),
      ),
    };
    const svc = new SaleListReadService(
      { list: vi.fn(async () => [ended]) } as never,
      lotRepo as never,
      { resolveManyUnique: vi.fn(async () => new Map()) } as never,
      {
        lookupByKeys: vi.fn(async () => new Map()),
        buildGalleryImages: vi.fn(),
        buildGalleryImagesWithLookup: vi.fn(),
      } as never,
      null,
      null,
      null,
      invoices,
    );

    const { data } = await svc.listForPublicApi({ limit: 20, offset: 0 });

    expect(invoices.findInvoicedSalePrices).toHaveBeenCalledWith(["sold"]);
    // The sale's 25% today would say £1,250; the invoice charged £1,200.
    expect(data[0]?.previewLots[0]?.checkoutPricing?.totalMajor).toBe("1200.00");
  });
});

describe("SaleListReadService sealed preview lots", () => {
  const lot = (id: string, over: Partial<Lot>): Lot =>
    ({
      ...lotRow(id, "s1"),
      startingPrice: "100.00",
      currentPrice: "750.00",
      auctionType: "sealed",
      ...over,
    }) as Lot;
  const lots = [
    lot("open-sealed", {}),
    lot("closed-sealed", { status: "ended", winnerId: "w" }),
    lot("open-english", { auctionType: "english" }),
  ];
  const run = (viewer?: { role?: string; staffRoles?: StaffRoles }) =>
    new SaleListReadService(
      { list: vi.fn(async () => [sale("s1")]) } as never,
      {
        countLotsBySaleIds: vi.fn(async () => new Map([["s1", 3]])),
        findPreviewLotsBySaleIds: vi.fn(async () => lots),
      } as never,
      { resolveManyUnique: vi.fn(async () => new Map()) } as never,
      {
        lookupByKeys: vi.fn(async () => new Map()),
        buildGalleryImages: vi.fn(async () => []),
        buildGalleryImagesWithLookup: vi.fn(async () => []),
      } as never,
    )
      .listForPublicApi({ limit: 20, offset: 0 }, viewer)
      .then(({ data }) => Object.fromEntries((data[0]?.previewLots ?? []).map((l) => [l.id, l])));

  it("shows an anonymous viewer the starting price of an open sealed lot only", async () => {
    const byId = await run();
    expect(byId["open-sealed"]?.currentPrice).toBe("100.00");
    expect(byId["closed-sealed"]?.currentPrice).toBe("750.00");
    expect(byId["open-english"]?.currentPrice).toBe("750.00");
  });

  it("masks for a signed-in client too", async () => {
    const byId = await run({ role: "client" });
    expect(byId["open-sealed"]?.currentPrice).toBe("100.00");
  });

  it("shows staff the real price of an open sealed lot", async () => {
    const byId = await run({ role: "staff", staffRoles: ["cataloguer"] });
    expect(byId["open-sealed"]?.currentPrice).toBe("750.00");
    expect(byId["open-english"]?.currentPrice).toBe("750.00");
  });
});

describe("SaleListReadService lot counts", () => {
  function countingService(counts: Map<string, number>, sales: Sale[]) {
    const lotRepo = {
      countLotsBySaleIds: vi.fn(async () => counts),
      // The preview is capped at four lots per sale, whatever the sale holds.
      findPreviewLotsBySaleIds: vi.fn(async (ids: string[], limit: number) =>
        ids.flatMap((saleId) =>
          Array.from({ length: limit }, (_, i) => lotRow(`${saleId}-lot-${i + 1}`, saleId)),
        ),
      ),
    };
    const svc = new SaleListReadService(
      { list: vi.fn(async () => sales) } as never,
      lotRepo as never,
      { resolveManyUnique: vi.fn(async () => new Map()) } as never,
      {
        lookupByKeys: vi.fn(async () => new Map()),
        buildGalleryImages: vi.fn(async () => []),
        buildGalleryImagesWithLookup: vi.fn(async () => []),
      } as never,
    );
    return { svc, lotRepo };
  }

  it("gives staff the real count of a sale with more lots than the preview shows", async () => {
    const draftAtg = { ...sale("s-atg"), status: "draft" } as Sale;
    const { svc, lotRepo } = countingService(
      new Map([
        ["s-atg", 265],
        ["s1", 3],
      ]),
      [draftAtg, sale("s1"), sale("s2")],
    );

    const { data } = await svc.listForPublicApi(
      { limit: 20, offset: 0 },
      { role: "staff", staffRoles: ["cataloguer"] },
    );

    expect(data.map((row) => [row.sale.id, row.lotCount])).toEqual([
      ["s-atg", 265],
      ["s1", 3],
      ["s2", 0],
    ]);
    expect(data[0]?.previewLots).toHaveLength(4);
    // One grouped count for the whole page, counting every non-deleted lot (no public filter).
    expect(lotRepo.countLotsBySaleIds).toHaveBeenCalledTimes(1);
    expect(lotRepo.countLotsBySaleIds).toHaveBeenCalledWith(["s-atg", "s1", "s2"], undefined);
  });

  it("reports 0, not the preview length, when the count has no entry for a sale", async () => {
    const { svc } = countingService(new Map(), [sale("s1")]);

    const { data } = await svc.listForPublicApi(
      { limit: 20, offset: 0 },
      { role: "staff", staffRoles: ["cataloguer"] },
    );

    expect(data[0]?.previewLots.length).toBeGreaterThan(0);
    expect(data[0]?.lotCount).toBe(0);
  });

  it("counts only public lots for a visitor", async () => {
    const { svc, lotRepo } = countingService(new Map([["s1", 265]]), [sale("s1")]);

    const { data } = await svc.listForPublicApi({ limit: 20, offset: 0 });

    expect(data[0]?.lotCount).toBe(265);
    expect(lotRepo.countLotsBySaleIds).toHaveBeenCalledWith(["s1"], { publicOnly: true });
  });
});

describe("SaleListReadService staff state", () => {
  function stateService() {
    const draft = { ...sale("s-atg"), status: "draft" } as Sale;
    const getSaleOwnerships = vi.fn(async (ids: string[]) =>
      ids.includes("s-atg")
        ? new Map([
            [
              "s-atg",
              {
                saleStatus: "draft",
                atgRemoteStatus: "published",
                atgLinked: true,
                atgSoldLotCount: 0,
                sellingPlatform: "atg",
                atgDistribution: "public_marketplace",
                saleStartTime: "2026-12-01T10:00:00.000Z",
                saleEndTime: "2026-12-20T10:00:00.000Z",
                atgLotCount: 4,
                atgEndedLotCount: 0,
              },
            ],
          ])
        : new Map(),
    );
    const forSales = vi.fn(
      async () => new Map([["s-atg", { state: { status: "draft" }, atgAuctionType: "Timed" }]]),
    );
    const svc = new SaleListReadService(
      { list: vi.fn(async () => [draft, sale("s1")]) } as never,
      {
        countLotsBySaleIds: vi.fn(async () => new Map()),
        findPreviewLotsBySaleIds: vi.fn(async () => []),
      } as never,
      { resolveManyUnique: vi.fn(async () => new Map()) } as never,
      {
        lookupByKeys: vi.fn(async () => new Map()),
        buildGalleryImages: vi.fn(async () => []),
        buildGalleryImagesWithLookup: vi.fn(async () => []),
      } as never,
      { getSaleOwnerships, getLotResults: vi.fn(async () => new Map()) } as never,
      null,
      null,
      null,
      { forSales } as never,
    );
    return { svc, getSaleOwnerships, forSales };
  }

  it("gives staff the state facts, from one ownership read shared with the platform tags", async () => {
    const { svc, getSaleOwnerships, forSales } = stateService();

    const { data } = await svc.listForPublicApi(
      { limit: 20, offset: 0 },
      { role: "staff", staffRoles: ["cataloguer"] },
    );

    expect(getSaleOwnerships).toHaveBeenCalledTimes(1);
    expect(forSales).toHaveBeenCalledTimes(1);
    expect(data[0]?.sale.sellingPlatform).toBe("atg");
    expect(data[0]?.staff).toEqual({ state: { status: "draft" }, atgAuctionType: "Timed" });
    expect(data[1]?.staff).toBeUndefined();
  });

  it("gives read-only staff the state facts as well", async () => {
    const { svc, forSales } = stateService();

    const { data } = await svc.listForPublicApi(
      { limit: 20, offset: 0 },
      { role: "staff", staffRoles: ["read_only"] },
    );

    expect(forSales).toHaveBeenCalledTimes(1);
    expect(data[0]?.staff).toBeDefined();
  });

  it("builds one sale's facts the same way, from one ownership read", async () => {
    const { svc, getSaleOwnerships, forSales } = stateService();
    const read = await svc.staffReadOf({ ...sale("s-atg"), status: "draft" } as Sale);
    expect(getSaleOwnerships).toHaveBeenCalledTimes(1);
    expect(forSales).toHaveBeenCalledTimes(1);
    expect(read).toEqual({ state: { status: "draft" }, atgAuctionType: "Timed" });
  });

  it("never gives a visitor the state facts", async () => {
    const { svc, forSales } = stateService();

    const { data } = await svc.listForPublicApi({ limit: 20, offset: 0 });

    expect(forSales).not.toHaveBeenCalled();
    expect(data.every((row) => row.staff === undefined)).toBe(true);
  });
});

describe("SaleListReadService room sessions", () => {
  it("tags a hybrid sale whose room is running and leaves the others alone", async () => {
    const hybrid = { ...sale("s-hybrid"), deliveryMode: "hybrid" } as Sale;
    const online = { ...sale("s-online"), deliveryMode: "online" } as Sale;
    const saleRepo = { list: vi.fn(async () => [hybrid, online]) };
    const lotRepo = {
      countLotsBySaleIds: vi.fn(async () => new Map<string, number>()),
      findPreviewLotsBySaleIds: vi.fn(async () => []),
    };
    const roomSessions = { findRunningSaleIds: vi.fn(async () => new Set(["s-hybrid"])) };
    const svc = new SaleListReadService(
      saleRepo as never,
      lotRepo as never,
      { resolveManyUnique: vi.fn(async () => new Map()) } as never,
      {
        lookupByKeys: vi.fn(async () => new Map()),
        buildGalleryImages: vi.fn(async () => []),
        buildGalleryImagesWithLookup: vi.fn(async () => []),
      } as never,
      null,
      null,
      null,
      null,
      null,
      roomSessions,
    );

    const { data } = await svc.listForPublicApi({ limit: 20, offset: 0 });

    expect(roomSessions.findRunningSaleIds).toHaveBeenCalledWith(["s-hybrid"]);
    expect(data.map((row) => row.sale.inRoomNow)).toEqual([true, undefined]);
  });
});

describe("SaleListReadService top lot pictures", () => {
  const topLot = (lotId: string, key: string) => ({
    lotId,
    lotNumber: 1,
    title: lotId,
    images: [key],
    price: { amountMinor: 100, currency: "GBP" },
  });
  const finalSummary = (lots: ReturnType<typeof topLot>[]) => ({
    state: "final" as const,
    lotCount: 2,
    soldCount: 2,
    currency: "GBP",
    totalWithPremium: "10.00",
    topLot: null,
    topLots: lots,
    soldAtLaxAuctions: false,
    endedAt: "2026-10-31T18:00:00.000Z",
  });

  it("presents the top lots with the previews in one batch: one resolve and one asset lookup", async () => {
    const ended = (id: string) => ({ ...sale(id), status: "ended" }) as Sale;
    const saleRepo = { list: vi.fn(async () => [ended("s1"), ended("s2")]) };
    const lotRepo = {
      countLotsBySaleIds: vi.fn(async () => new Map<string, number>()),
      findPreviewLotsBySaleIds: vi.fn(async () => [lotRow("p1", "s1")]),
    };
    const resolveManyUnique = vi.fn(
      async (keys: string[]) => new Map(keys.map((k) => [k, `https://cdn.test/${k}`])),
    );
    const asset = { src: "https://cdn.test/t1", width: 4, height: 5 };
    const lookupByKeys = vi.fn(async (keys: string[]) => new Map(keys.map((k) => [k, { key: k }])));
    const enricher = {
      lookupByKeys,
      buildGalleryImages: vi.fn(async () => []),
      buildGalleryImagesWithLookup: vi.fn(async (keys: string[]) => keys.map(() => asset)),
    };
    const summaries = new Map([
      ["s1", finalSummary([topLot("t1", "t1"), topLot("t2", "t2")])],
      ["s2", finalSummary([topLot("t3", "t3")])],
    ]);
    const svc = new SaleListReadService(
      saleRepo as never,
      lotRepo as never,
      { resolveManyUnique } as never,
      enricher as never,
      null,
      { summarise: vi.fn(async () => summaries) },
    );

    const { data } = await svc.listForPublicApi({ limit: 20, offset: 0, status: "ended" });

    expect(resolveManyUnique).toHaveBeenCalledTimes(1);
    expect(lookupByKeys).toHaveBeenCalledTimes(1);
    const keys = resolveManyUnique.mock.calls[0]?.[0] ?? [];
    expect(keys).toEqual(expect.arrayContaining(["img-p1", "t1", "t2", "t3"]));
    const first = data[0]?.resultsSummary;
    expect(first?.state === "final" && first.topLots[0]).toMatchObject({
      lotId: "t1",
      images: ["https://cdn.test/t1"],
      imageAssets: [asset],
    });
    const second = data[1]?.resultsSummary;
    expect(second?.state === "final" && second.topLots[0]?.images).toEqual(["https://cdn.test/t3"]);
  });
});
