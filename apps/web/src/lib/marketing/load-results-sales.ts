import "server-only";

import { getServerSalesList } from "@/lib/data/http/sales.server";
import type { ListSalesQuery } from "@/lib/data/http/sales.types";
import { type LoadResult, settle } from "@/lib/marketing/load-result";
import { type ResultsRowVM, buildResultsRows, resultsYears } from "@/lib/marketing/results-page.vm";

export const RESULTS_PAGE_SIZE = 12;

/** More than any page needs, so years and the lots filter see every sale that has results. */
const ENDED_SALES_WINDOW = 100;

/**
 * Ended sales, newest first, and never a test sale: the public Results page is for real results,
 * and a signed-in staff member would otherwise see the test sales the public cannot.
 */
export const RESULTS_SALES_QUERY = {
  status: "ended",
  sort: "endDesc",
  excludeTest: true,
} as const satisfies ListSalesQuery;

export type ResultsSalesPage = {
  rows: ResultsRowVM[];
  hasMore: boolean;
};

/** Ended sales with results, newest first, one page at a time. A failed read is not "no sales". */
export async function loadResultsSalesPage(page: number): Promise<LoadResult<ResultsSalesPage>> {
  return settle("results sales", async () => {
    const offset = (page - 1) * RESULTS_PAGE_SIZE;
    const sales = await getServerSalesList({
      ...RESULTS_SALES_QUERY,
      limit: RESULTS_PAGE_SIZE + 1,
      offset,
    });
    const hasMore = sales.length > RESULTS_PAGE_SIZE;
    return { rows: buildResultsRows(sales.slice(0, RESULTS_PAGE_SIZE)), hasMore };
  });
}

/** Years in which a sale with results closed. A failed read gives none, which hides the filter. */
export async function loadResultsYears(): Promise<number[]> {
  const result = await settle("results years", async () =>
    resultsYears(await getServerSalesList({ ...RESULTS_SALES_QUERY, limit: ENDED_SALES_WINDOW })),
  );
  return result.ok ? result.value : [];
}
