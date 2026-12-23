import "server-only";

import { atgDisplayListLot } from "@/lib/catalog/atg-catalog-display";
import {
  CATALOGUE_FETCH_POLICIES,
  buildLotListQuery,
  catalogueFetch,
} from "@/lib/catalog/catalog.server";
import type { ListLotsParams } from "@/lib/data/contracts";
import { getServerApiBase } from "@/lib/data/http/hc-server";
import { parseLot } from "@/lib/data/http/parse";
import { type SaleListRow, parseSaleListRowApiPayload } from "@/lib/sale-list-row";
import type { Lot, Sale } from "@auction/types";

export type HomeSaleListQuery = {
  status?: Sale["status"];
  statuses?: Sale["status"][];
  categoryId?: string;
  limit?: number;
  offset?: number;
  sort?: "createdDesc" | "startAsc" | "endDesc";
  /** Only the sales pinned to the home page, in pin order. */
  pinned?: boolean;
};

function buildHomeSalesQuery(params: HomeSaleListQuery): Record<string, string> {
  const q: Record<string, string> = {
    limit: String(params.limit ?? 24),
    offset: String(params.offset ?? 0),
  };
  if (params.statuses?.length) q.statuses = params.statuses.join(",");
  else if (params.status) q.status = params.status;
  if (params.categoryId) q.categoryId = params.categoryId;
  if (params.sort) q.sort = params.sort;
  if (params.pinned) q.pinned = "1";
  return q;
}

/**
 * The lots a home section may draw from. A lot of a sale run on ATG is a LAX draft; it is read by
 * its display status (open or ended) so it joins the rails and rows, and it keeps its ATG tag so
 * its card shows the ATG line, never a LAX price, clock or watch.
 */
export async function fetchHomeLots(params: ListLotsParams): Promise<Lot[]> {
  const qs = new URLSearchParams(buildLotListQuery(params));
  const res = await catalogueFetch(
    `${getServerApiBase()}/lots?${qs.toString()}`,
    CATALOGUE_FETCH_POLICIES.home,
  );
  if (!res.ok) throw new Error(`Failed to list home lots: ${res.status}`);
  const body = (await res.json()) as { data: unknown[] };
  return body.data.map((raw) => atgDisplayListLot(parseLot(raw)));
}

export async function fetchHomeSales(params: HomeSaleListQuery = {}): Promise<SaleListRow[]> {
  const qs = new URLSearchParams(buildHomeSalesQuery(params));
  const res = await catalogueFetch(
    `${getServerApiBase()}/sales?${qs.toString()}`,
    CATALOGUE_FETCH_POLICIES.home,
  );
  if (!res.ok) throw new Error(`Failed to list home sales: ${res.status}`);
  const body = (await res.json()) as { data: unknown[] };
  return body.data.map(parseSaleListRowApiPayload);
}

/**
 * The still picture staff set for the home selling band, or null when none is set. Cached like
 * the rest of the home page's reads; a failed read leaves the placeholder, never fails the page.
 */
export async function fetchHomeSellingStaffImage(): Promise<string | null> {
  try {
    const res = await catalogueFetch(
      `${getServerApiBase()}/home/selling-image`,
      CATALOGUE_FETCH_POLICIES.home,
    );
    if (!res.ok) throw new Error(`Failed to read the home selling image: ${res.status}`);
    const body = (await res.json()) as { data?: { imageKey?: unknown } };
    const key = body.data?.imageKey;
    return typeof key === "string" && key.trim().length > 0 ? key.trim() : null;
  } catch (err) {
    console.error("[fetchHomeSellingStaffImage] read failed", err);
    return null;
  }
}
