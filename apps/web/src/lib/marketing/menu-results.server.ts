import "server-only";

import { CATALOGUE_FETCH_POLICIES, catalogueFetch } from "@/lib/data/http/catalogue-fetch";
import { readJsonBody, readListEnvelope } from "@/lib/data/http/envelope";
import { getServerApiBase } from "@/lib/data/http/hc-server";
import { buildSalesQuery } from "@/lib/data/http/sales.reader";
import { saleListRowSchema } from "@/lib/data/http/sales.schema";
import { readMenuDepartmentLookup } from "@/lib/marketing/menu-departments.server";
import type { MenuResults } from "@/lib/marketing/menu-results";
import {
  type MenuResultsSalesReader,
  composeMenuResults,
} from "@/lib/marketing/menu-results.composer";
import { cache } from "react";

/** A hung API call must not hold a socket open; the header's own wait is far shorter. */
export const MENU_RESULTS_READ_ABORT_MS = 10_000;

/** The public sales list, in the menu's cache window (60 s) and under the sales tag. */
const readMenuSales: MenuResultsSalesReader = async (query) => {
  const params = new URLSearchParams(buildSalesQuery(query));
  const res = await catalogueFetch(
    `${getServerApiBase()}/sales?${params.toString()}`,
    CATALOGUE_FETCH_POLICIES.megaMenuSales,
    { signal: AbortSignal.timeout(MENU_RESULTS_READ_ABORT_MS) },
  );
  if (!res.ok) throw new Error(`Menu results request failed: ${res.status}`);
  const body = await readJsonBody(res);
  return readListEnvelope(body, saleListRowSchema, "GET /sales").rows;
};

/** The Results menu's tiles, once per request; `null` means Results stays a plain link. */
export const loadCachedMenuResults = cache(
  (): Promise<MenuResults | null> => composeMenuResults(readMenuSales, readMenuDepartmentLookup),
);
