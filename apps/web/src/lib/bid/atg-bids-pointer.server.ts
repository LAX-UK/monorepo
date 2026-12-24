import "server-only";

import { type AtgBidsPointerVm, buildAtgBidsPointer } from "@/lib/bid/atg-bids-pointer";
import { atgBidHref } from "@/lib/catalog/atg-bid-link";
import { CATALOGUE_FETCH_POLICIES, catalogueFetch } from "@/lib/data/http/catalogue-fetch";
import { readJsonBody, readListEnvelope } from "@/lib/data/http/envelope";
import { buildSalesQuery } from "@/lib/data/http/sales.reader";
import { saleListRowSchema } from "@/lib/data/http/sales.schema";
import { getServerApiBase } from "@/lib/data/http/server-api-base";
import { OPEN_MENU_SALES_QUERY } from "@/lib/marketing/menu-auctions.composer";
import { cache } from "react";

/**
 * The open sales the header's Auctions menu already reads: the same address and cache policy, so
 * the answer is the menu's cached read and My bids adds no request of its own.
 */
const readOpenSales = cache(async () => {
  const params = new URLSearchParams(buildSalesQuery(OPEN_MENU_SALES_QUERY));
  const res = await catalogueFetch(
    `${getServerApiBase()}/sales?${params.toString()}`,
    CATALOGUE_FETCH_POLICIES.megaMenuSales,
    { signal: AbortSignal.timeout(10_000) },
  );
  if (!res.ok) throw new Error(`Open sales request failed: ${res.status}`);
  return readListEnvelope(await readJsonBody(res), saleListRowSchema, "GET /sales").rows;
});

/** The pointer row for My bids, or null with no open ATG sale or when the sales cannot be read. */
export async function loadAtgBidsPointer(): Promise<AtgBidsPointerVm | null> {
  const rows = await readOpenSales().catch(() => null);
  return buildAtgBidsPointer(rows, atgBidHref());
}
