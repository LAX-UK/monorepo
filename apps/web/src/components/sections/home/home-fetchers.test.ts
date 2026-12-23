import type { Lot } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const catalogueFetch = vi.fn();
vi.mock("@/lib/catalog/catalog.server", () => ({
  CATALOGUE_FETCH_POLICIES: { home: {} },
  buildLotListQuery: () => ({}),
  catalogueFetch: (...args: unknown[]) => catalogueFetch(...args),
}));
vi.mock("@/lib/data/http/hc-server", () => ({ getServerApiBase: () => "http://api" }));
vi.mock("@/lib/data/http/parse", () => ({ parseLot: (raw: unknown) => raw }));

import { fetchHomeLots, fetchHomeSales } from "./home-fetchers";

const lot = (over: Partial<Lot>) =>
  ({ id: "l1", status: "draft", startTime: new Date("2026-10-13T12:00:00Z"), ...over }) as Lot;

function respondWith(lots: Lot[]) {
  catalogueFetch.mockResolvedValue({ ok: true, json: async () => ({ data: lots }) });
}

describe("fetchHomeLots", () => {
  beforeEach(() => catalogueFetch.mockReset());

  it("reads a lot of an ATG-run sale by its display status so it reaches the home sections", async () => {
    respondWith([lot({ atgSaleState: "live" })]);
    const [read] = await fetchHomeLots({ saleId: "s1" });
    expect(read).toMatchObject({ status: "active", atgSaleState: "live" });
  });

  it("leaves a LAX draft lot a draft, for the home sections to drop", async () => {
    respondWith([lot({})]);
    const [read] = await fetchHomeLots({ saleId: "s1" });
    expect(read?.status).toBe("draft");
  });
});

describe("fetchHomeSales", () => {
  beforeEach(() => catalogueFetch.mockReset());

  it("asks for the pinned sales with pinned=1, and not otherwise", async () => {
    catalogueFetch.mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });
    await fetchHomeSales({ statuses: ["scheduled", "active"], pinned: true, limit: 3 });
    await fetchHomeSales({ statuses: ["scheduled", "active"], limit: 12 });
    const [pinned, plain] = catalogueFetch.mock.calls.map(([url]) => new URL(String(url)));
    expect(pinned?.searchParams.get("pinned")).toBe("1");
    expect(pinned?.searchParams.get("limit")).toBe("3");
    expect(plain?.searchParams.has("pinned")).toBe(false);
  });
});
