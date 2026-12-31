/**
 * The lot statuses a saleroom catalogue can be filtered by; "All" is the absence of one. Kept free
 * of imports because links on many routes read it.
 */
const SALEROOM_STATUS_FILTERS = ["live", "upcoming", "ended", "withdrawn"] as const;

export type SaleroomCatalogStatusFilter = (typeof SALEROOM_STATUS_FILTERS)[number];

export function parseSaleroomStatusFilter(
  raw: string | null | undefined,
): SaleroomCatalogStatusFilter | null {
  return SALEROOM_STATUS_FILTERS.find((filter) => filter === raw) ?? null;
}
