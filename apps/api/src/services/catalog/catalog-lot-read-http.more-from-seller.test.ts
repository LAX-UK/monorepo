import type { Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { createCatalogLotReadHttpFixture } from "../../testing/catalog-lot-read-http-fixture.js";
import { CachedCatalogueListService } from "../cached-catalogue-list.service.js";
import { MORE_FROM_SELLER_LIMIT } from "../interfaces/catalog-routes/catalog-lot-read-http.js";

const SELLER_ID = "sentinel-seller-account-id";
const SELLER_USER = "sentinel-seller-user-id";
const SELLER_NAME = "Sentinel Consignor Ltd";

const memoryCache = () => {
  const store = new Map<string, string>();
  return {
    get: async (key: string) => store.get(key) ?? null,
    set: async (key: string, value: string) => {
      store.set(key, value);
    },
    del: async (key: string) => {
      store.delete(key);
    },
  };
};

function row(id: string, status: "active" | "scheduled", extra: Record<string, unknown> = {}) {
  return {
    id,
    saleId: null,
    lotNumber: 1,
    title: `Lot ${id}`,
    status,
    currentPrice: "100.00",
    startingPrice: "100.00",
    auctionType: "english",
    medium: null,
    startTime: null,
    endTime: null,
    images: [],
    categoryIds: [],
    marketingDetails: {},
    // What a leak would look like: none of these may reach the response.
    sellerId: SELLER_USER,
    sellerLegalEntityId: SELLER_ID,
    sellerName: SELLER_NAME,
    ...extra,
  };
}

const current = {
  id: "current",
  saleId: null,
  status: "active",
  sellerLegalEntityId: SELLER_ID,
  sellerId: SELLER_USER,
} as unknown as Lot;

function setup(options: {
  lot?: Lot | null;
  sale?: unknown;
  open?: ReturnType<typeof row>[];
  upcoming?: ReturnType<typeof row>[];
  sales?: Array<{ id: string; title: string }>;
}) {
  const lot = options.lot === undefined ? current : options.lot;
  const listLotsForPublicApi = vi.fn(async (filter: { status?: string }) => ({
    data: filter.status === "active" ? (options.open ?? []) : (options.upcoming ?? []),
  }));
  const http = createCatalogLotReadHttpFixture({
    lotService: { getById: vi.fn(async () => lot), listLotsForPublicApi } as never,
    saleService: {
      getByIdForPublicCatalog: vi.fn(async () => options.sale ?? null),
      findByIds: vi.fn(async () => options.sales ?? []),
    } as never,
    cachedCatalogueListService: new CachedCatalogueListService(memoryCache(), 60),
  });
  return { http, listLotsForPublicApi };
}

const idsOf = (body: unknown) => (body as { data: Array<{ id: string }> }).data.map((l) => l.id);

describe("more from the same seller (public read)", () => {
  it("lists open lots first, then upcoming ones, in the order the list gives them", async () => {
    const { http } = setup({
      open: [row("open-1", "active"), row("open-2", "active")],
      upcoming: [row("soon-1", "scheduled")],
    });
    const response = await http.listMoreFromSeller({ lotId: "current" });
    expect(response.status).toBe(200);
    expect(idsOf(response.body)).toEqual(["open-1", "open-2", "soon-1"]);
  });

  it("leaves out the lot being viewed, wherever it falls", async () => {
    const { http } = setup({
      open: [row("current", "active"), row("open-1", "active")],
      upcoming: [row("soon-1", "scheduled")],
    });
    const response = await http.listMoreFromSeller({ lotId: "current" });
    expect(idsOf(response.body)).toEqual(["open-1", "soon-1"]);
  });

  it(`never returns more than ${MORE_FROM_SELLER_LIMIT}, and reads no upcoming lots once open ones fill it`, async () => {
    const open = Array.from({ length: 12 }, (_, i) => row(`open-${i}`, "active"));
    const { http, listLotsForPublicApi } = setup({ open, upcoming: [row("soon", "scheduled")] });
    const response = await http.listMoreFromSeller({ lotId: "current" });
    expect(idsOf(response.body)).toEqual(open.slice(0, MORE_FROM_SELLER_LIMIT).map((l) => l.id));
    expect(listLotsForPublicApi).toHaveBeenCalledTimes(1);
  });

  it("tops up with upcoming lots only as far as the cap", async () => {
    const open = Array.from({ length: 6 }, (_, i) => row(`open-${i}`, "active"));
    const upcoming = Array.from({ length: 6 }, (_, i) => row(`soon-${i}`, "scheduled"));
    const { http } = setup({ open, upcoming });
    const response = await http.listMoreFromSeller({ lotId: "current" });
    expect(idsOf(response.body)).toHaveLength(MORE_FROM_SELLER_LIMIT);
    expect(idsOf(response.body).slice(6)).toEqual(["soon-0", "soon-1"]);
  });

  it("asks the list as an anonymous reader, for the seller the lot names", async () => {
    const { http, listLotsForPublicApi } = setup({ open: [row("open-1", "active")] });
    await http.listMoreFromSeller({ lotId: "current" });
    const [filter, role, staffRoles, members, serverPartyFilter] = listLotsForPublicApi.mock
      .calls[0] as unknown[];
    expect(filter).toMatchObject({ status: "active" });
    // The seller is the server's own filter; the reader's filter and member accounts carry none.
    expect(filter).not.toHaveProperty("sellerLegalEntityId");
    expect(role).toBeUndefined();
    expect(staffRoles).toBeUndefined();
    expect(members).toBeUndefined();
    expect(serverPartyFilter).toEqual({ sellerLegalEntityId: SELLER_ID });
  });

  it("names each lot's sale, since the lots come from different sales", async () => {
    const { http } = setup({
      open: [
        row("open-1", "active", { saleId: "sale-a" }),
        row("open-2", "active", { saleId: "sale-b" }),
        row("open-3", "active"),
      ],
      sales: [
        { id: "sale-a", title: "Autumn Sale" },
        { id: "sale-b", title: "Winter Sale" },
      ],
    });
    const { body } = await http.listMoreFromSeller({ lotId: "current" });
    const titles = (body as { data: Array<{ saleTitle: string | null }> }).data.map(
      (l) => l.saleTitle,
    );
    expect(titles).toEqual(["Autumn Sale", "Winter Sale", null]);
  });

  it("names no seller, in any field, whatever the rows carry", async () => {
    const { http } = setup({
      open: [row("open-1", "active")],
      upcoming: [row("soon-1", "scheduled")],
    });
    const response = await http.listMoreFromSeller({ lotId: "current" });
    const json = JSON.stringify(response.body);
    for (const secret of [SELLER_ID, SELLER_USER, SELLER_NAME]) {
      expect(json).not.toContain(secret);
    }
    for (const key of ["sellerId", "sellerLegalEntityId", "sellerName"]) {
      expect(json).not.toContain(key);
    }
  });

  it("is a 404 for a lot that does not exist or that the public cannot read", async () => {
    expect((await setup({ lot: null }).http.listMoreFromSeller({ lotId: "x" })).status).toBe(404);
    const draft = { ...current, status: "draft" } as unknown as Lot;
    const { http, listLotsForPublicApi } = setup({ lot: draft, open: [row("o", "active")] });
    expect((await http.listMoreFromSeller({ lotId: "current" })).status).toBe(404);
    expect(listLotsForPublicApi).not.toHaveBeenCalled();
  });

  it("is a 404 for a lot of a test sale", async () => {
    const inTest = { ...current, saleId: "sale-1" } as unknown as Lot;
    const { http } = setup({
      lot: inTest,
      sale: { id: "sale-1", status: "active", isTest: true },
      open: [row("o", "active")],
    });
    expect((await http.listMoreFromSeller({ lotId: "current" })).status).toBe(404);
  });

  it("is empty for a withdrawn lot and for a lot with no seller", async () => {
    const withdrawn = { ...current, saleId: "sale-1", status: "cancelled" } as unknown as Lot;
    const publicSale = { id: "sale-1", status: "active", isTest: false };
    const a = setup({ lot: withdrawn, sale: publicSale, open: [row("o", "active")] });
    expect((await a.http.listMoreFromSeller({ lotId: "current" })).body).toEqual({ data: [] });
    expect(a.listLotsForPublicApi).not.toHaveBeenCalled();

    const orphan = { ...current, sellerLegalEntityId: null } as unknown as Lot;
    const b = setup({ lot: orphan, open: [row("o", "active")] });
    expect((await b.http.listMoreFromSeller({ lotId: "current" })).body).toEqual({ data: [] });
    expect(b.listLotsForPublicApi).not.toHaveBeenCalled();
  });

  it("reads once for repeat requests: the answer is the same for everyone, so it is shared", async () => {
    const { http, listLotsForPublicApi } = setup({ open: [row("open-1", "active")] });
    await http.listMoreFromSeller({ lotId: "current" });
    await http.listMoreFromSeller({ lotId: "current" });
    // Open, then upcoming, for the first request only.
    expect(listLotsForPublicApi).toHaveBeenCalledTimes(2);
  });
});
