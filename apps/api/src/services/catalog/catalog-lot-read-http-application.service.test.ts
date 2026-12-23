import { describe, expect, it, vi } from "vitest";

import type { LotViewer } from "../../lib/public-lot-parties.js";
import { presentLotsForPublic } from "../../lib/public-lot-result.js";
import { createCatalogLotReadHttpFixture } from "../../testing/catalog-lot-read-http-fixture.js";
import { CachedCatalogueListService } from "../cached-catalogue-list.service.js";
import type { ICacheProvider } from "../interfaces/cache.js";

function createMemoryCache(): ICacheProvider {
  const store = new Map<string, string>();
  return {
    get: async (key) => store.get(key) ?? null,
    set: async (key, value) => {
      store.set(key, value);
    },
    del: async (key) => {
      store.delete(key);
    },
  };
}

describe("CatalogLotReadHttpApplicationService", () => {
  it("deduplicates anonymous list loads via cached catalogue service", async () => {
    const listLotsForPublicApi = vi.fn().mockResolvedValue({ data: [] });
    const cachedCatalogueListService = new CachedCatalogueListService(createMemoryCache(), 60);
    const lotReadHttp = createCatalogLotReadHttpFixture({
      lotService: {
        listLotsForPublicApi,
        getById: vi.fn(),
        countMatching: vi.fn(),
        archiveEndedSummary: vi.fn(),
      },
      cachedCatalogueListService,
    });
    const query = { limit: 10, offset: 0, resolveImages: "1" as const };

    await lotReadHttp.listLots({ query, viewer: {} });
    await lotReadHttp.listLots({ query, viewer: {} });

    expect(listLotsForPublicApi).toHaveBeenCalledTimes(1);
  });

  describe("staff status reading", () => {
    const NOW = new Date("2026-12-13T18:00:00Z");
    const staffViewer = { role: "staff" as const, staffRoles: ["cataloguer"] as never };
    const lot = { id: "lot_1", saleId: "sale_1", status: "draft" as const };

    function setup() {
      const listLotsForPublicApi = vi.fn().mockResolvedValue({ data: [lot] });
      const countMatching = vi.fn().mockResolvedValue(3);
      const forLots = vi
        .fn()
        .mockResolvedValue(new Map([["lot_1", { outcome: "open", sale: { status: "draft" } }]]));
      const lotReadHttp = createCatalogLotReadHttpFixture({
        lotService: { listLotsForPublicApi, getById: vi.fn(), countMatching },
        saleService: { findByIds: vi.fn().mockResolvedValue([{ id: "sale_1", timeZone: "UTC" }]) },
        cachedCatalogueListService: new CachedCatalogueListService(createMemoryCache(), 60),
        lotStaffRead: { forLots } as never,
        now: () => NOW,
      });
      return { lotReadHttp, listLotsForPublicApi, countMatching, forLots };
    }

    it("lists a lot on ATG with the facts its state is read from, for staff", async () => {
      const { lotReadHttp, listLotsForPublicApi, forLots } = setup();
      const response = await lotReadHttp.listLots({
        query: { limit: 20, offset: 0, status: "active", staffStatus: "1", resolveImages: "0" },
        viewer: staffViewer,
      });
      expect(listLotsForPublicApi.mock.calls[0]?.[0]).toMatchObject({ staffNow: NOW });
      expect(forLots).toHaveBeenCalledTimes(1);
      const [row] = (response.body as { data: Array<{ staff?: unknown }> }).data;
      expect(row?.staff).toMatchObject({ outcome: "open" });
    });

    it("reads the staff facts once for the whole page, whatever its size", async () => {
      const { lotReadHttp, forLots } = setup();
      await lotReadHttp.listLots({
        query: { limit: 20, offset: 0, resolveImages: "0" },
        viewer: staffViewer,
      });
      expect(forLots).toHaveBeenCalledTimes(1);
    });

    it("ignores the staff flag, and never reads ATG facts, for the public", async () => {
      const { lotReadHttp, listLotsForPublicApi, forLots } = setup();
      await lotReadHttp.listLots({
        query: { limit: 20, offset: 0, staffStatus: "1", resolveImages: "0" },
        viewer: {},
      });
      expect(listLotsForPublicApi.mock.calls[0]?.[0]).not.toHaveProperty("staffNow");
      expect(forLots).not.toHaveBeenCalled();
    });

    it("keeps the staff flag out of the public cache key", async () => {
      const { lotReadHttp, listLotsForPublicApi } = setup();
      const base = { limit: 20, offset: 0, resolveImages: "0" as const };
      await lotReadHttp.listLots({ query: base, viewer: {} });
      await lotReadHttp.listLots({ query: { ...base, staffStatus: "1" }, viewer: {} });
      expect(listLotsForPublicApi).toHaveBeenCalledTimes(1);
    });

    it("tells staff where each lot sits in its sale's featured lots, with no extra read", async () => {
      const findByIds = vi.fn().mockResolvedValue([
        {
          id: "sale_1",
          timeZone: "UTC",
          status: "scheduled",
          featuredLotIds: ["stale_1", "lot_2", "lot_1"],
        },
      ]);
      const lotReadHttp = createCatalogLotReadHttpFixture({
        lotService: {
          listLotsForPublicApi: vi.fn().mockResolvedValue({
            data: [
              { id: "lot_1", saleId: "sale_1", status: "draft" },
              { id: "lot_3", saleId: "sale_1", status: "draft" },
              { id: "lot_4", saleId: null, status: "draft" },
            ],
          }),
          getById: vi.fn(),
          countMatching: vi.fn(),
        },
        saleService: { findByIds },
        cachedCatalogueListService: new CachedCatalogueListService(createMemoryCache(), 60),
        now: () => NOW,
      });
      const response = await lotReadHttp.listLots({
        query: { limit: 20, offset: 0, resolveImages: "0" },
        viewer: staffViewer,
      });
      const rows = (response.body as { data: Array<Record<string, unknown>> }).data;
      expect(rows[0]).toMatchObject({
        featuredRank: 3,
        saleFeaturedCount: 3,
        saleStatus: "scheduled",
      });
      expect(rows[1]).toMatchObject({ featuredRank: null, saleFeaturedCount: 3 });
      expect(rows[2]).not.toHaveProperty("featuredRank");
      expect(findByIds).toHaveBeenCalledTimes(1);
    });

    it("counts by the staff reading for staff only", async () => {
      const { lotReadHttp, countMatching } = setup();
      const query = { limit: 20, offset: 0, status: "draft" as const, staffStatus: "1" as const };
      await lotReadHttp.countLots({ query, viewer: staffViewer });
      await lotReadHttp.countLots({ query, viewer: {} });
      expect(countMatching.mock.calls[0]?.[0]).toMatchObject({ staffNow: NOW });
      expect(countMatching.mock.calls[1]?.[0]).not.toHaveProperty("staffNow");
    });
  });

  it("skips anonymous cache when needsPhotos is requested", async () => {
    const listLotsForPublicApi = vi.fn().mockResolvedValue({ data: [] });
    const cachedCatalogueListService = new CachedCatalogueListService(createMemoryCache(), 60);
    const lotReadHttp = createCatalogLotReadHttpFixture({
      lotService: {
        listLotsForPublicApi,
        getById: vi.fn(),
        countMatching: vi.fn(),
        archiveEndedSummary: vi.fn(),
      },
      cachedCatalogueListService,
    });

    await lotReadHttp.listLots({
      query: { limit: 5, offset: 0, needsPhotos: "1", resolveImages: "1" },
      viewer: { role: "staff", staffRoles: ["cataloguer"] },
    });
    await lotReadHttp.listLots({
      query: { limit: 5, offset: 0, needsPhotos: "1", resolveImages: "1" },
      viewer: { role: "staff", staffRoles: ["cataloguer"] },
    });

    expect(listLotsForPublicApi).toHaveBeenCalledTimes(2);
  });

  describe("list by consignor", () => {
    const read = async (viewer: Record<string, unknown>, memberOf: string[]) => {
      const listLotsForPublicApi = vi.fn().mockResolvedValue({ data: [] });
      const findActiveMembership = vi.fn(async (_user: string, id: string) =>
        memberOf.includes(id) ? { id } : null,
      );
      const lotReadHttp = createCatalogLotReadHttpFixture({
        lotService: {
          listLotsForPublicApi,
          getById: vi.fn(),
          countMatching: vi.fn(),
          archiveEndedSummary: vi.fn(),
        },
        legalEntityRepository: { findActiveMembership } as never,
        cachedCatalogueListService: new CachedCatalogueListService(createMemoryCache(), 60),
      });
      await lotReadHttp.listLots({
        query: { limit: 5, offset: 0, resolveImages: "1", sellerId: "seller-1" },
        viewer: viewer as never,
      });
      return {
        passed: listLotsForPublicApi.mock.calls[0]?.[3] as Set<string>,
        findActiveMembership,
      };
    };

    it("asks nothing and passes no account for a signed-out reader", async () => {
      const { passed, findActiveMembership } = await read({}, []);
      expect(passed.size).toBe(0);
      expect(findActiveMembership).not.toHaveBeenCalled();
    });

    it("passes no account for a signed-in reader who is not a member", async () => {
      const { passed } = await read({ userId: "u1", role: "client" }, []);
      expect(passed.size).toBe(0);
    });

    it("passes the account for a member", async () => {
      const { passed } = await read({ userId: "u1", role: "client" }, ["seller-1"]);
      expect([...passed]).toEqual(["seller-1"]);
    });
  });

  describe("lot detail of a withdrawn lot", () => {
    const publicSale = { id: "s1", status: "ended", buyerPremiumTiers: null };
    const lot = (status: string, saleId: string | null = "s1") => ({
      id: "lot-1",
      saleId,
      lotNumber: 3,
      title: "Harbour lights",
      description: null,
      medium: "Oil",
      dimensions: null,
      images: [],
      categoryId: "c1",
      auctionType: "english",
      status,
      startingPrice: "100.00",
      reservePrice: "500.00",
      currentPrice: "900.00",
      buyerPremiumRate: "0.25",
      minBidIncrement: "10.00",
      winnerId: "buyer-1",
      startTime: new Date("2026-10-01T10:00:00Z"),
      endTime: new Date("2026-10-31T10:00:00Z"),
      marketingDetails: { estimate: { low: "1000", high: "2000", currency: "GBP" } },
    });
    const detail = (found: ReturnType<typeof lot>, sale: unknown = publicSale) =>
      createCatalogLotReadHttpFixture({
        lotService: {
          listLotsForPublicApi: vi.fn(),
          getById: vi.fn().mockResolvedValue(found),
        },
        saleService: { getByIdForPublicCatalog: vi.fn().mockResolvedValue(sale) } as never,
        cachedCatalogueListService: new CachedCatalogueListService(createMemoryCache(), 60),
        now: () => new Date("2026-11-01T12:00:00Z"),
      });

    it("is public with the status withdrawn and no price, history or actions", async () => {
      const res = await detail(lot("cancelled")).getLotDetail({ lotId: "lot-1", viewer: {} });
      expect(res.status).toBe(200);
      const data = (res.body as { data: Record<string, unknown> }).data;
      expect(data).toMatchObject({ id: "lot-1", status: "withdrawn", title: "Harbour lights" });
      for (const key of [
        "currentPrice",
        "startingPrice",
        "reservePrice",
        "winnerId",
        "marketingDetails",
        "checkoutPricing",
        "nextBidAmount",
        "validBidAmounts",
        "buyersPremium",
        "hammerPrice",
        "soldForWithPremium",
        "startTime",
        "endTime",
      ]) {
        expect(data).not.toHaveProperty(key);
      }
    });

    it("stays unknown for a voided lot", async () => {
      const res = await detail(lot("voided")).getLotDetail({ lotId: "lot-1", viewer: {} });
      expect(res.status).toBe(404);
    });

    it("stays unknown when the sale is not public or the lot has no sale", async () => {
      const draftSale = { id: "s1", status: "draft", buyerPremiumTiers: null };
      expect(
        (await detail(lot("cancelled"), draftSale).getLotDetail({ lotId: "lot-1", viewer: {} }))
          .status,
      ).toBe(404);
      expect(
        (await detail(lot("cancelled", null), null).getLotDetail({ lotId: "lot-1", viewer: {} }))
          .status,
      ).toBe(404);
    });

    it("gives staff the full lot", async () => {
      const res = await detail(lot("cancelled")).getLotDetail({
        lotId: "lot-1",
        viewer: { role: "staff", staffRoles: ["cataloguer"] },
      });
      expect(res.status).toBe(200);
      expect((res.body as { data: Record<string, unknown> }).data).toMatchObject({
        status: "cancelled",
        currentPrice: "900.00",
      });
    });
  });

  describe("lot detail while the result is still open", () => {
    const publicSale = { id: "s1", status: "ended", buyerPremiumTiers: null };
    const defaulted = {
      id: "lot-1",
      saleId: "s1",
      lotNumber: 3,
      title: "Harbour lights",
      description: null,
      medium: "Oil",
      dimensions: null,
      images: [],
      categoryId: "c1",
      auctionType: "english",
      status: "ended",
      startingPrice: "100.00",
      reservePrice: "500.00",
      currentPrice: "88000.00",
      buyerPremiumRate: "0.25",
      minBidIncrement: "10.00",
      winnerId: "next-bidder-user",
      buyerLegalEntityId: "next-bidder-entity",
      sellerLegalEntityId: "consignor-entity",
      startTime: new Date("2026-10-01T10:00:00Z"),
      endTime: new Date("2026-10-31T10:00:00Z"),
      marketingDetails: {},
    };
    const open = (pendingIds: string[], memberOf: string[] = []) =>
      createCatalogLotReadHttpFixture({
        legalEntityRepository: {
          findActiveMembership: vi.fn(async (_userId: string, id: string) =>
            memberOf.includes(id) ? { id } : null,
          ),
        } as never,
        lotService: {
          listLotsForPublicApi: vi.fn(),
          getById: vi.fn().mockResolvedValue(defaulted),
          presentForPublic: (lots: readonly { id: string }[], viewer?: LotViewer) =>
            presentLotsForPublic(
              {
                pendingAmong: async (ids: readonly string[]) =>
                  new Set(ids.filter((id) => pendingIds.includes(id))),
              },
              lots as never,
              viewer,
            ),
        } as never,
        saleService: { getByIdForPublicCatalog: vi.fn().mockResolvedValue(publicSale) } as never,
        cachedCatalogueListService: new CachedCatalogueListService(createMemoryCache(), 60),
        now: () => new Date("2026-11-01T12:00:00Z"),
      });

    it("says only that the lot ended: no buyer, no price, no hammer, nothing of the offer", async () => {
      const res = await open(["lot-1"]).getLotDetail({ lotId: "lot-1", viewer: {} });
      expect(res.status).toBe(200);
      const data = (res.body as { data: Record<string, unknown> }).data;
      expect(data).toMatchObject({
        status: "ended",
        resultPending: true,
        hammerPrice: null,
        soldForWithPremium: null,
      });
      expect(data).not.toHaveProperty("winnerId");
      const json = JSON.stringify(data);
      for (const secret of ["88000", "next-bidder", "reoffer", "default"]) {
        expect(json).not.toContain(secret);
      }
    });

    it("shows a lot whose result is final as sold", async () => {
      const res = await open([]).getLotDetail({ lotId: "lot-1", viewer: {} });
      const data = (res.body as { data: Record<string, unknown> }).data;
      expect(data).toMatchObject({ hasWinner: true, hammerPrice: "88000.00" });
      expect(data).not.toHaveProperty("resultPending");
      expect(data).not.toHaveProperty("winnerId");
    });

    describe("who is named on the lot", () => {
      const read = async (
        viewer: { userId?: string; role?: string; staffRoles?: string[] },
        memberOf: string[] = [],
      ) => {
        const res = await open([], memberOf).getLotDetail({
          lotId: "lot-1",
          viewer: viewer as never,
        });
        return (res.body as { data: Record<string, unknown> }).data;
      };
      const PARTY_VALUES = ["next-bidder-user", "next-bidder-entity", "consignor-entity"];

      it("names neither the buyer nor the seller to a signed-out reader", async () => {
        const data = await read({});
        for (const key of ["winnerId", "buyerLegalEntityId", "sellerLegalEntityId"]) {
          expect(data).not.toHaveProperty(key);
        }
        expect(data.hasWinner).toBe(true);
        const json = JSON.stringify(data);
        for (const value of PARTY_VALUES) expect(json).not.toContain(value);
      });

      it("names neither to a different signed-in buyer", async () => {
        const data = await read({ userId: "other-buyer", role: "client" }, ["other-entity"]);
        const json = JSON.stringify(data);
        for (const value of PARTY_VALUES) expect(json).not.toContain(value);
        expect(data.hasWinner).toBe(true);
      });

      it("shows the winner their own win", async () => {
        const data = await read({ userId: "next-bidder-user", role: "client" });
        expect(data).toMatchObject({ winnerId: "next-bidder-user", hasWinner: true });
        expect(JSON.stringify(data)).not.toContain("consignor-entity");
      });

      it("shows a buyer who acts for the winning account their own win", async () => {
        const data = await read({ userId: "colleague", role: "client" }, ["next-bidder-entity"]);
        expect(data).toMatchObject({ buyerLegalEntityId: "next-bidder-entity" });
        expect(JSON.stringify(data)).not.toContain("consignor-entity");
      });

      it("shows a member of the consigning account their own consignment", async () => {
        const data = await read({ userId: "member", role: "client" }, ["consignor-entity"]);
        expect(data).toMatchObject({ sellerLegalEntityId: "consignor-entity" });
        expect(JSON.stringify(data)).not.toContain("next-bidder");
      });
    });

    it("gives staff the real buyer and price", async () => {
      const res = await open(["lot-1"]).getLotDetail({
        lotId: "lot-1",
        viewer: { role: "staff", staffRoles: ["cataloguer"] },
      });
      const data = (res.body as { data: Record<string, unknown> }).data;
      expect(data).toMatchObject({ winnerId: "next-bidder-user", currentPrice: "88000.00" });
      expect(data).not.toHaveProperty("resultPending");
    });
  });
});

describe("storage terms on the public lot read", () => {
  const lot = {
    id: "lot-1",
    saleId: "s1",
    lotNumber: 3,
    title: "Harbour lights",
    description: null,
    medium: "Oil",
    dimensions: null,
    images: [],
    categoryId: "c1",
    auctionType: "english",
    status: "active",
    startingPrice: "100.00",
    reservePrice: null,
    currentPrice: "100.00",
    buyerPremiumRate: "0.25",
    minBidIncrement: "10.00",
    winnerId: null,
    startTime: new Date("2026-10-01T10:00:00Z"),
    endTime: new Date("2026-12-31T10:00:00Z"),
    marketingDetails: {},
  };
  const findTermsInForce = vi.fn();
  const read = (venueId: string | null) =>
    createCatalogLotReadHttpFixture({
      storageTerms: { findTermsInForce },
      lotService: { listLotsForPublicApi: vi.fn(), getById: vi.fn().mockResolvedValue(lot) },
      saleService: {
        getByIdForPublicCatalog: vi.fn().mockResolvedValue({
          id: "s1",
          status: "active",
          venueId,
          buyerPremiumTiers: null,
          endTime: new Date("2026-12-31T10:00:00Z"),
        }),
      } as never,
      cachedCatalogueListService: new CachedCatalogueListService(createMemoryCache(), 60),
      now: () => new Date("2026-11-01T12:00:00Z"),
    });
  const detail = async (venueId: string | null) =>
    (await read(venueId).getLotDetail({ lotId: "lot-1", viewer: {} })).body as {
      data: { storageTerms: string | null };
    };

  const RECORD = {
    freeDays: 14,
    countMode: "calendar",
    standardDailyPence: 0,
    largeDailyPence: null,
    handlingFeePence: 0,
    effectiveFrom: "2026-10-01",
  };

  it("carries the sentence for the place the sale is held at", async () => {
    findTermsInForce.mockResolvedValue(RECORD);
    expect((await detail("venue-1")).data.storageTerms).toContain(
      "Storage is free for 14 days after your payment clears.",
    );
    // The lot is sold under the terms in force when its sale closes (ST9), not today's.
    expect(findTermsInForce).toHaveBeenCalledWith("venue-1", "2026-12-31");
  });

  it("carries none when the sale has no venue or the place has set none", async () => {
    findTermsInForce.mockResolvedValue(null);
    expect((await detail(null)).data.storageTerms).toBeNull();
    expect((await detail("venue-1")).data.storageTerms).toBeNull();
  });

  it("serves the lot without it when the terms cannot be read", async () => {
    findTermsInForce.mockRejectedValue(new Error("db down"));
    expect((await detail("venue-1")).data.storageTerms).toBeNull();
  });

  describe("lot detail of a lot run on ATG", () => {
    const atgSale = {
      id: "s1",
      status: "draft",
      sellingPlatform: "atg",
      atgAuctionState: "live",
      atgDistribution: "public_marketplace",
      isTest: false,
      buyerPremiumTiers: null,
    };
    const draftLot = {
      id: "lot-1",
      saleId: "s1",
      lotNumber: 3,
      title: "Harbour lights",
      description: null,
      medium: "Oil",
      dimensions: null,
      images: [],
      categoryId: "c1",
      auctionType: "english",
      status: "draft",
      startingPrice: "100.00",
      reservePrice: null,
      currentPrice: "100.00",
      buyerPremiumRate: "0.25",
      minBidIncrement: "10.00",
      winnerId: null,
      startTime: new Date("2026-10-01T10:00:00Z"),
      endTime: new Date("2026-10-31T10:00:00Z"),
      marketingDetails: {},
    };

    it("carries its ATG tags, so the page never has to guess them from the sale", async () => {
      const withAtgState = vi.fn(async (lots: readonly object[]) =>
        lots.map((l) => ({ ...l, atgSaleState: "live", atgClosed: false })),
      );
      const lotReadHttp = createCatalogLotReadHttpFixture({
        lotService: {
          listLotsForPublicApi: vi.fn(),
          getById: vi.fn().mockResolvedValue(draftLot),
          withAtgState: withAtgState as never,
        },
        saleService: { getByIdForPublicCatalog: vi.fn().mockResolvedValue(atgSale) } as never,
        cachedCatalogueListService: new CachedCatalogueListService(createMemoryCache(), 60),
        now: () => new Date("2026-11-01T12:00:00Z"),
      });
      const res = await lotReadHttp.getLotDetail({ lotId: "lot-1", viewer: {} });
      expect(res.status).toBe(200);
      expect((res.body as { data: Record<string, unknown> }).data).toMatchObject({
        atgSaleState: "live",
        atgClosed: false,
      });
      expect(withAtgState).toHaveBeenCalledWith(
        [expect.objectContaining({ id: "lot-1" })],
        atgSale,
      );
    });
  });
});
