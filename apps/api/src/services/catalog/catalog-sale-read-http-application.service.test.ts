import type { SaleResultsSummary } from "@auction/domain";
import type { Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { CachedCatalogueListService } from "../cached-catalogue-list.service.js";
import type { ICacheProvider } from "../interfaces/cache.js";
import type { ISaleResultsSummaryService } from "../sale-results-summary.service.js";
import { CatalogSaleReadHttpApplicationService } from "./catalog-sale-read-http-application.service.js";

const memoryCache = (): ICacheProvider => {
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
};

const finalSummary: SaleResultsSummary = {
  state: "final",
  lotCount: 24,
  soldCount: 18,
  currency: "GBP",
  totalWithPremium: "186400.00",
  topLot: { lotId: "lot-9", priceWithPremium: "42000.00" },
  topLots: [],
  soldAtLaxAuctions: false,
  endedAt: "2026-10-31T18:00:00.000Z",
};

const endedSale = { id: "s1", title: "Autumn", status: "ended" } as Sale;

function build(input: {
  rows?: unknown[];
  detail?: unknown;
  summaries?: Map<string, SaleResultsSummary>;
  /** Sale ids whose saleroom session is running. */
  inRoom?: string[];
}) {
  const summarise = vi.fn(async () => input.summaries ?? new Map<string, SaleResultsSummary>());
  const saleResults: ISaleResultsSummaryService = { summarise };
  const listForPublicApi = vi.fn(async (_filter?: object) => ({ data: input.rows ?? [] }));
  const http = new CatalogSaleReadHttpApplicationService(
    {
      listForPublicApi,
      withRoomSession: async (sale: { id: string }) =>
        input.inRoom?.includes(sale.id) ? { ...sale, inRoomNow: true } : sale,
    } as never,
    new CachedCatalogueListService(memoryCache(), 20),
    {} as never,
    {} as never,
    { getSaleDetailForPublicApi: vi.fn(async () => input.detail ?? null) } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    saleResults,
  );
  return { http, summarise, listForPublicApi };
}

describe("GET /sales?status=ended rows", () => {
  it("carry the results summary the list read attached", async () => {
    const { http } = build({
      rows: [
        { sale: endedSale, lotCount: 24, previewLots: [], resultsSummary: finalSummary },
        {
          sale: { ...endedSale, id: "s2" },
          lotCount: 10,
          previewLots: [],
          resultsSummary: { state: "finalising", pendingLotCount: 2 },
        },
      ],
    });
    const res = await http.listSales({
      query: { status: "ended", sort: "endDesc", limit: 20, offset: 0 },
      viewer: {},
    });
    expect(res.status).toBe(200);
    const rows = (res.body as { data: Record<string, unknown>[] }).data;
    expect(rows.map((r) => r.resultsSummary)).toEqual([
      finalSummary,
      { state: "finalising", pendingLotCount: 2 },
    ]);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
      "lotCount",
      "lots",
      "resultsSummary",
      "sale",
    ]);
  });

  it("has a null summary for a sale that has not ended", async () => {
    const { http } = build({
      rows: [
        {
          sale: { ...endedSale, status: "scheduled" },
          lotCount: 4,
          previewLots: [],
          resultsSummary: null,
        },
      ],
    });
    const res = await http.listSales({
      query: { sort: "createdDesc", limit: 20, offset: 0 },
      viewer: {},
    });
    const rows = (res.body as { data: { resultsSummary: unknown }[] }).data;
    expect(rows[0]?.resultsSummary).toBeNull();
  });
});

describe("GET /sales cache for anonymous callers", () => {
  it("ignores staff-only filters, so they cannot create extra cache entries", async () => {
    const { http, listForPublicApi } = build({ rows: [] });
    const base = { sort: "createdDesc" as const, limit: 20, offset: 0 };
    await http.listSales({ query: base, viewer: {} });
    await http.listSales({ query: { ...base, staffState: "draft" }, viewer: {} });
    await http.listSales({ query: { ...base, needsSetup: "1" }, viewer: {} });
    await http.listSales({
      query: { ...base, ids: ["11111111-1111-4111-8111-111111111111"] },
      viewer: {},
    });
    expect(listForPublicApi).toHaveBeenCalledTimes(1);
  });
});

describe("GET /sales?excludeTest=1", () => {
  const base = { sort: "endDesc" as const, limit: 20, offset: 0 };

  it("asks the list to leave test sales out, whoever is signed in", async () => {
    const { http, listForPublicApi } = build({ rows: [] });
    await http.listSales({ query: { ...base, excludeTest: "1" }, viewer: {} });
    await http.listSales({
      query: { ...base, excludeTest: "1" },
      viewer: { userId: "staff-1", role: "admin" },
    });
    const filters = listForPublicApi.mock.calls.map(([filter]) => filter);
    expect(filters).toHaveLength(2);
    for (const filter of filters) expect(filter).toMatchObject({ excludeTestSales: true });
  });

  it("does not set the flag when it is not asked for", async () => {
    const { http, listForPublicApi } = build({ rows: [] });
    await http.listSales({ query: base, viewer: { userId: "staff-1", role: "admin" } });
    expect(listForPublicApi.mock.calls[0]?.[0]).not.toHaveProperty("excludeTestSales");
  });
});

describe("GET /sales?pinned=1", () => {
  const base = { sort: "createdDesc" as const, limit: 20, offset: 0 };

  it("asks for the pinned sales only, and never more than 3", async () => {
    const { http, listForPublicApi } = build({ rows: [] });
    await http.listSales({ query: { ...base, pinned: "1", limit: 100 }, viewer: {} });
    expect(listForPublicApi).toHaveBeenCalledWith(
      expect.objectContaining({ pinnedOnly: true, limit: 3 }),
      expect.anything(),
    );
  });

  it("leaves the list alone without the filter", async () => {
    const { http, listForPublicApi } = build({ rows: [] });
    await http.listSales({ query: base, viewer: {} });
    expect(listForPublicApi).toHaveBeenCalledWith(
      expect.objectContaining({ pinnedOnly: false, limit: 20 }),
      expect.anything(),
    );
  });

  it("keeps the pinned list apart from the plain list in the public cache", async () => {
    const { http, listForPublicApi } = build({ rows: [] });
    await http.listSales({ query: base, viewer: {} });
    await http.listSales({ query: { ...base, pinned: "1" }, viewer: {} });
    expect(listForPublicApi).toHaveBeenCalledTimes(2);
  });
});

describe("GET /sales/:id", () => {
  const detail = {
    data: { sale: endedSale, lots: [], viewer: { isFollowing: false } },
  };

  it("carries the final summary", async () => {
    const { http, summarise } = build({
      detail,
      summaries: new Map([["s1", finalSummary]]),
    });
    const res = await http.getSaleDetail({ saleId: "s1", viewer: {} });
    expect(res.status).toBe(200);
    const data = (res.body as { data: Record<string, unknown> }).data;
    expect(Object.keys(data).sort()).toEqual(["lots", "resultsSummary", "sale", "viewer"]);
    expect(data.resultsSummary).toEqual(finalSummary);
    expect(summarise).toHaveBeenCalledWith([endedSale]);
  });

  it("tags the sale running in the room, as the sales list does", async () => {
    const running = { ...endedSale, status: "active", deliveryMode: "hybrid" } as Sale;
    const { http } = build({
      detail: { data: { sale: running, lots: [], viewer: { isFollowing: false } } },
      inRoom: ["s1"],
    });
    const res = await http.getSaleDetail({ saleId: "s1", viewer: {} });
    const data = (res.body as { data: { sale: Sale } }).data;
    expect(data.sale.inRoomNow).toBe(true);
  });

  it("carries a null summary before the sale has results", async () => {
    const { http } = build({ detail });
    const res = await http.getSaleDetail({ saleId: "s1", viewer: {} });
    expect((res.body as { data: { resultsSummary: unknown } }).data.resultsSummary).toBeNull();
  });

  it("is 404 for an unknown or non-public sale", async () => {
    const { http } = build({});
    const res = await http.getSaleDetail({ saleId: "s1", viewer: {} });
    expect(res.status).toBe(404);
  });
});

describe("GET /sales/:id/catalog-admin", () => {
  function adminHttp(staffReadOf: (sale: unknown) => Promise<unknown>) {
    const sale = { id: "s1", title: "Prints", status: "draft" } as Sale;
    return new CatalogSaleReadHttpApplicationService(
      { staffReadOf: vi.fn(staffReadOf) } as never,
      new CachedCatalogueListService(memoryCache(), 20),
      {} as never,
      { getDeleteEligibility: vi.fn(async () => null) } as never,
      { getSaleDetailForCatalogAdmin: vi.fn(async () => ({ data: { sale, lots: [] } })) } as never,
      {} as never,
      { isConfigured: () => false } as never,
      {} as never,
      {} as never,
      { summarise: vi.fn(async () => new Map()) } as never,
    );
  }

  it("carries the state facts the header reads, built as a list row's are", async () => {
    const facts = { state: { status: "draft" }, atgAuctionType: "Timed" };
    const staffReadOf = vi.fn(async () => facts);
    const res = await adminHttp(staffReadOf).getCatalogAdminDetail({
      saleId: "s1",
      viewer: { role: "staff", staffRoles: ["read_only"] },
    });
    expect(res.status).toBe(200);
    expect((res.body as { data: { staff: unknown } }).data.staff).toEqual(facts);
    expect(staffReadOf).toHaveBeenCalledWith(expect.objectContaining({ id: "s1" }));
  });

  it("leaves the facts out when none can be built", async () => {
    const res = await adminHttp(async () => undefined).getCatalogAdminDetail({
      saleId: "s1",
      viewer: { role: "staff", staffRoles: ["read_only"] },
    });
    expect((res.body as { data: object }).data).not.toHaveProperty("staff");
  });

  it("refuses a client", async () => {
    const res = await adminHttp(async () => undefined).getCatalogAdminDetail({
      saleId: "s1",
      viewer: { role: "client" },
    });
    expect(res.status).toBe(403);
  });
});

describe("GET /sales/:id/saleroom/status", () => {
  const room = {
    status: "live",
    currentLotId: "lot-1",
    nextLotId: "lot-2",
    currentLot: { id: "lot-1", lotNumber: 7, title: "A bronze" },
  };

  function statusHttp(sale: Partial<Sale> | null) {
    return new CatalogSaleReadHttpApplicationService(
      {} as never,
      new CachedCatalogueListService(memoryCache(), 20),
      {} as never,
      {} as never,
      { getByIdForPublicCatalog: vi.fn(async () => sale) } as never,
      { getPublicSessionStatus: vi.fn(async () => room) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
  }

  it("names the on-block lot for a sale the public catalogue shows", async () => {
    const res = await statusHttp({ id: "s1", status: "active" }).getSaleroomStatus({
      saleId: "s1",
    });
    expect((res.body as { data: typeof room }).data.currentLot?.title).toBe("A bronze");
  });

  it("leaves the lot unnamed for a test sale", async () => {
    const res = await statusHttp({ id: "s1", status: "active", isTest: true }).getSaleroomStatus({
      saleId: "s1",
    });
    const data = (res.body as { data: { currentLot: unknown; status: string } }).data;
    expect(data.currentLot).toBeNull();
    expect(data.status).toBe("live");
  });
});
