import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({ sales: vi.fn() }));
vi.mock("@/lib/data/http/sales.server", () => ({ getServerSalesList: mocks.sales }));

import { buildSalesQuery } from "@/lib/data/http/sales.reader";
import {
  RESULTS_PAGE_SIZE,
  RESULTS_SALES_QUERY,
  loadResultsSalesPage,
  loadResultsYears,
} from "@/lib/marketing/load-results-sales";

beforeEach(() => {
  mocks.sales.mockReset().mockResolvedValue([]);
});

describe("the Results page's sales read", () => {
  it("never includes test sales on a page of results", async () => {
    await loadResultsSalesPage(2);
    expect(mocks.sales).toHaveBeenCalledWith({
      status: "ended",
      sort: "endDesc",
      excludeTest: true,
      limit: RESULTS_PAGE_SIZE + 1,
      offset: RESULTS_PAGE_SIZE,
    });
  });

  it("never includes test sales in the years it offers", async () => {
    await loadResultsYears();
    expect(mocks.sales).toHaveBeenCalledWith(expect.objectContaining({ excludeTest: true }));
  });

  it("sends the flag to the API as excludeTest=1", () => {
    expect(buildSalesQuery(RESULTS_SALES_QUERY)).toMatchObject({
      status: "ended",
      sort: "endDesc",
      excludeTest: "1",
    });
    expect(buildSalesQuery({ status: "ended" })).not.toHaveProperty("excludeTest");
  });
});
