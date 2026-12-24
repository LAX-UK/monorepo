import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadAdminSalesListPage } from "./load-sales-list-page";

const { fetchSales, getSummary } = vi.hoisted(() => ({
  fetchSales: vi.fn(),
  getSummary: vi.fn(),
}));

vi.mock("@/lib/admin/admin-list-controllers", () => ({
  salesListController: {
    parseQuery: (sp: Record<string, string | undefined>) => ({
      q: sp.q,
      status: sp.status,
      lifecycle: sp.lifecycle,
      delivery: sp.delivery,
      limit: Number(sp.limit ?? 25),
      offset: Number(sp.offset ?? 0),
      sort: sp.sort,
    }),
    fetch: fetchSales,
  },
}));

vi.mock("@/lib/data/http/admin-sales-summary.server", () => ({
  EMPTY_ADMIN_SALES_LIST_SUMMARY: {
    activeCount: 0,
    upcomingCount: 0,
    draftCount: 0,
    completedCount: 0,
    avgLotsPerSale: 0,
    totalHammerValue: "0",
    lensCounts: { all: 0, upcoming: 0, live: 0, closed: 0, settled: 0, setup: 0 },
  },
  getAdminSalesListSummary: getSummary,
}));

describe("loadAdminSalesListPage", () => {
  // A failed read is logged; these tests read the log instead of printing it.
  const log = vi.spyOn(console, "error");

  afterEach(() => log.mockReset());

  beforeEach(() => {
    log.mockImplementation(() => {});
    fetchSales.mockReset();
    getSummary.mockReset();
    getSummary.mockResolvedValue({
      activeCount: 0,
      upcomingCount: 0,
      draftCount: 0,
      completedCount: 0,
      avgLotsPerSale: 0,
      totalHammerValue: "0",
      lensCounts: { all: 0, upcoming: 0, live: 0, closed: 0, settled: 0, setup: 0 },
    });
  });

  it("contains list failures and returns a composition-ready empty model", async () => {
    fetchSales.mockRejectedValue(new Error("Sales unavailable"));

    const result = await loadAdminSalesListPage({ lens: "all", limit: "25", offset: "0" });

    expect(result.loadFailed).toBe(true);
    expect(result.boardRows).toEqual([]);
    expect(result.boardPagination).toBeNull();
  });

  it("keeps the technical detail of a failure in the log, not in the page model", async () => {
    fetchSales.mockRejectedValue(new Error("Failed to load sales: 500"));

    const result = await loadAdminSalesListPage({ lens: "all", limit: "25", offset: "0" });

    expect(JSON.stringify(result)).not.toContain("Failed to load sales: 500");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("sales"), expect.any(Error));
  });

  it("reads a list that loaded as loaded", async () => {
    fetchSales.mockResolvedValue({ rows: [], offset: 0, limit: 25, hasNextPage: false });

    const result = await loadAdminSalesListPage({ lens: "all", limit: "25", offset: "0" });

    expect(result.loadFailed).toBe(false);
  });

  it("gives no summary, rather than zeros, when the summary could not be read", async () => {
    getSummary.mockRejectedValue(new Error("Failed to load sales summary: 500"));
    fetchSales.mockResolvedValue({ rows: [], offset: 0, limit: 25, hasNextPage: false });

    const result = await loadAdminSalesListPage({ lens: "all", limit: "25", offset: "0" });

    expect(result.salesSummary).toBeNull();
    expect(result.lensesItems.every((lens) => lens.badge === undefined)).toBe(true);
    expect(result.listPaginationTotal).toBeUndefined();
  });

  it("shows every tab's count, zero included, when the summary loaded", async () => {
    fetchSales.mockResolvedValue({ rows: [], offset: 0, limit: 25, hasNextPage: false });

    const result = await loadAdminSalesListPage({ lens: "all", limit: "25", offset: "0" });

    expect(result.lensesItems.map((lens) => lens.badge)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
