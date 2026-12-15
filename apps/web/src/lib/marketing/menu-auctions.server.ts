import "server-only";

import { CATALOGUE_FETCH_POLICIES, catalogueFetch } from "@/lib/data/http/catalogue-fetch";
import { categoryRowSchema } from "@/lib/data/http/categories.schema";
import { readJsonBody, readListEnvelope } from "@/lib/data/http/envelope";
import { getServerApiBase } from "@/lib/data/http/hc-server";
import { buildSalesQuery } from "@/lib/data/http/sales.reader";
import { saleListRowSchema } from "@/lib/data/http/sales.schema";
import type { MenuAuctions } from "@/lib/marketing/menu-auctions";
import {
  type MenuCategoryReader,
  type MenuSalesReader,
  composeMenuAuctions,
} from "@/lib/marketing/menu-auctions.composer";
import { cache } from "react";

/** A hung API call must not hold a socket open; the header's own wait is far shorter. */
export const MENU_AUCTIONS_READ_ABORT_MS = 10_000;

/** The public sales list, in the menu's cache window (60 s) and under the sales tag. */
const readMenuSales: MenuSalesReader = async (query) => {
  const params = new URLSearchParams(buildSalesQuery(query));
  const res = await catalogueFetch(
    `${getServerApiBase()}/sales?${params.toString()}`,
    CATALOGUE_FETCH_POLICIES.megaMenuSales,
    { signal: AbortSignal.timeout(MENU_AUCTIONS_READ_ABORT_MS) },
  );
  if (!res.ok) throw new Error(`Menu sales request failed: ${res.status}`);
  const body = await readJsonBody(res);
  return readListEnvelope(body, saleListRowSchema, "GET /sales").rows;
};

/** The public categories (the five-minute menu window). */
const readMenuCategories: MenuCategoryReader = async () => {
  const res = await catalogueFetch(
    `${getServerApiBase()}/categories`,
    CATALOGUE_FETCH_POLICIES.megaMenu,
    { signal: AbortSignal.timeout(MENU_AUCTIONS_READ_ABORT_MS) },
  );
  if (!res.ok) throw new Error(`Menu categories request failed: ${res.status}`);
  const body = await readJsonBody(res);
  return readListEnvelope(body, categoryRowSchema, "GET /categories").rows;
};

/** The Auctions menu's tiles, once per request; `null` means the plain link list. */
export const loadCachedMenuAuctions = cache(
  (): Promise<MenuAuctions | null> => composeMenuAuctions(readMenuSales, readMenuCategories),
);
