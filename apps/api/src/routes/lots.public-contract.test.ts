import type { Lot, StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../container.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { createCatalogLotReadHttpFixture } from "../testing/catalog-lot-read-http-fixture.js";
import { passThroughAccountOnboarding } from "../testing/pass-through-account-onboarding.middleware.js";
import { stubBiddingRouteServices } from "../testing/stub-bidding-route-services.js";
import { stubCatalogRouteServices } from "../testing/stub-catalog-route-services.js";
import { createLotRoutes } from "./lots.js";

const lotId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const RESOURCE_AUTHORIZATION = "Bearer test-lax-bid-api-token";

function draftLot(): Lot {
  return {
    id: lotId,
    saleId: null,
    lotNumber: 1,
    title: "Draft lot",
    description: null,
    medium: null,
    dimensions: null,
    images: [],
    categoryId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    auctionType: "english",
    startingPrice: "100",
    reservePrice: null,
    buyNowPrice: null,
    currentPrice: "100",
    buyerPremiumRate: "0.25",
    minBidIncrement: "10",
    dutchDecrementAmount: null,
    dutchDecrementIntervalMs: 0,
    dutchLastDecrementAt: null,
    startTime: new Date("2026-06-01T12:00:00.000Z"),
    endTime: new Date("2026-06-02T12:00:00.000Z"),
    status: "draft",
    winnerId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    marketingDetails: {},
  };
}

function activeLot(): Lot {
  return {
    ...draftLot(),
    status: "active",
    reservePrice: "27000.00",
    currentPrice: "1101.00",
    saleId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  };
}

function mount(
  user: { id: string; role: string; staffRoles?: StaffRoles | undefined } | null,
  lot: Lot = draftLot(),
) {
  const app = new Hono();
  const listLotsForPublicApi = vi.fn().mockResolvedValue({ data: [] });
  const getById = vi.fn().mockResolvedValue(lot);
  const cachedCatalogueListService = {
    buildKey: (_route: string, query: Record<string, unknown>) => JSON.stringify(query),
    getOrLoad: async (_key: string, load: () => Promise<unknown>) => load(),
  };
  const lotReadHttp = createCatalogLotReadHttpFixture({
    lotService: {
      listLotsForPublicApi,
      getById,
      countMatching: vi.fn(),
      archiveEndedSummary: vi.fn(),
    },
    saleService: {
      getById: vi.fn().mockResolvedValue(null),
      getByIdForPublicCatalog: vi.fn().mockResolvedValue(null),
      findByIds: vi.fn().mockResolvedValue([]),
    },
    cachedCatalogueListService: cachedCatalogueListService as never,
  });
  const container = {
    userSuspensionChecker: { isSuspended: vi.fn().mockResolvedValue(false) },
    catalogRoutes: stubCatalogRouteServices({ lotReadHttp }),
    redis: null,
    env: {},
    kycService: null,
    bidding: stubBiddingRouteServices(),
    requireSubmissionsLegalEntityContext: vi.fn(),
  } as unknown as Container;
  const authenticator: IAuthenticator = {
    getSessionUser: vi.fn().mockResolvedValue(user ? { ...user, scopes: ["bid.read"] } : null),
  };
  app.route("/lots", createLotRoutes(container, authenticator, passThroughAccountOnboarding));
  return { app, listLotsForPublicApi, getById };
}

describe("lots public contract", () => {
  it("lists via listLotsForPublicApi for anonymous callers", async () => {
    const { app, listLotsForPublicApi } = mount(null);
    const res = await app.request("http://t/lots?limit=10");
    expect(res.status).toBe(200);
    expect(listLotsForPublicApi).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 10 }),
      undefined,
      undefined,
      expect.any(Set),
    );
  });

  it("returns each listed lot's measured pictures so the home cover can size its plate", async () => {
    const imageAssets = [
      { src: "https://cdn.example/a.jpg", width: 1200, height: 800, blurDataURL: "data:x" },
    ];
    const { app, listLotsForPublicApi } = mount(null);
    listLotsForPublicApi.mockResolvedValueOnce({
      data: [{ ...activeLot(), images: ["https://cdn.example/a.jpg"], imageAssets }],
    });
    const res = await app.request("http://t/lots?saleId=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Array<{ imageAssets?: unknown }> };
    expect(body.data[0]?.imageAssets).toEqual(imageAssets);
  });

  it("returns 403 for needsPhotos when caller cannot manage catalogue", async () => {
    const { app } = mount(null);
    const res = await app.request("http://t/lots?needsPhotos=1");
    expect(res.status).toBe(403);
  });

  it("returns 404 for draft lot detail when anonymous", async () => {
    const { app } = mount(null);
    const res = await app.request(`http://t/lots/${lotId}`);
    expect(res.status).toBe(404);
  });

  it("strips reservePrice from public lot detail for anonymous callers", async () => {
    const saleId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const lot = activeLot();
    const app = new Hono();
    const getById = vi.fn().mockResolvedValue(lot);
    const cachedCatalogueListService = {
      buildKey: (_route: string, query: Record<string, unknown>) => JSON.stringify(query),
      getOrLoad: async (_key: string, load: () => Promise<unknown>) => load(),
    };
    const lotReadHttp = createCatalogLotReadHttpFixture({
      lotService: {
        getById,
        listLotsForPublicApi: vi.fn(),
        countMatching: vi.fn(),
        archiveEndedSummary: vi.fn(),
      },
      saleService: {
        getByIdForPublicCatalog: vi.fn().mockResolvedValue({
          id: saleId,
          status: "active",
          deliveryMode: "online",
          allowOnlineBidsBeforeGoLive: true,
        }),
        findByIds: vi.fn().mockResolvedValue([]),
      },
      cachedCatalogueListService: cachedCatalogueListService as never,
    });
    const container = {
      userSuspensionChecker: { isSuspended: vi.fn().mockResolvedValue(false) },
      catalogRoutes: stubCatalogRouteServices({ lotReadHttp }),
      redis: null,
      env: {},
      kycService: null,
      bidding: stubBiddingRouteServices(),
      requireSubmissionsLegalEntityContext: vi.fn(),
    } as unknown as Container;
    const authenticator: IAuthenticator = {
      getSessionUser: vi.fn().mockResolvedValue(null),
    };
    app.route("/lots", createLotRoutes(container, authenticator, passThroughAccountOnboarding));

    const res = await app.request(`http://t/lots/${lotId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Record<string, unknown> };
    expect(body.data).not.toHaveProperty("reservePrice");
    expect(body.data).toMatchObject({
      hasReserve: true,
      reserveMet: false,
      currentPrice: "1101.00",
    });
  });

  it("returns 200 for draft lot detail when catalogue staff", async () => {
    const { app } = mount({ id: "staff-1", role: "staff", staffRoles: ["cataloguer"] });
    const res = await app.request(`http://t/lots/${lotId}`, {
      headers: { authorization: RESOURCE_AUTHORIZATION },
    });
    expect(res.status).toBe(200);
  });

  it("preserves ended archive list when status=ended", async () => {
    const { app, listLotsForPublicApi } = mount(null);
    const res = await app.request("http://t/lots?status=ended&limit=5");
    expect(res.status).toBe(200);
    expect(listLotsForPublicApi).toHaveBeenCalledWith(
      expect.objectContaining({ status: "ended" }),
      undefined,
      undefined,
      expect.any(Set),
    );
  });
});
