import type { WithdrawnCatalogueRow } from "@/lib/data/http/sales.types";
import type { SaleroomCatalogStatus } from "@/lib/marketing/marketing-status-filters";
import { withdrawnRowsFor } from "@/lib/marketing/saleroom/catalogue-rows";
import type { Lot } from "@auction/types";

/** Lots per status option; `all` is every row the unfiltered catalogue shows, withdrawn lots included. */
export type SaleroomStatusCounts = Record<SaleroomCatalogStatus, number>;

const STATUS_OF_LOT: Partial<Record<Lot["status"], Exclude<SaleroomCatalogStatus, "all">>> = {
  active: "live",
  scheduled: "upcoming",
  ended: "ended",
};

/**
 * Lots per status for the lot-status options, with the search applied but not the status itself,
 * so each option says how many lots choosing it would give. The sale's lots are counted in memory,
 * so this answers only when the page holds every lot of the sale; otherwise it returns null and
 * the options show no counts rather than counts for one page. Withdrawn lots are listed at their
 * number, so they have their own count and are part of "All".
 */
export function countSaleroomStatuses(
  lots: readonly Lot[],
  options: {
    catalogSearch: string;
    holdsWholeCatalogue: boolean;
    withdrawn?: readonly WithdrawnCatalogueRow[];
  },
): SaleroomStatusCounts | null {
  if (!options.holdsWholeCatalogue) return null;
  const needle = options.catalogSearch.trim().toLowerCase();
  const counts: SaleroomStatusCounts = { all: 0, live: 0, upcoming: 0, ended: 0, withdrawn: 0 };
  const seen = new Set<string>();
  for (const lot of lots) {
    if (seen.has(lot.id)) continue;
    seen.add(lot.id);
    if (needle && !lot.title.toLowerCase().includes(needle)) continue;
    counts.all += 1;
    const status = STATUS_OF_LOT[lot.status];
    if (status) counts[status] += 1;
  }
  counts.withdrawn = withdrawnRowsFor(options.withdrawn ?? [], {
    statusFilter: null,
    catalogSearch: options.catalogSearch,
  }).length;
  counts.all += counts.withdrawn;
  return counts;
}
