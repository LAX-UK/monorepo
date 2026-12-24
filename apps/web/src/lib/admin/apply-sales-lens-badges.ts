import type { SaleLensId } from "@/lib/admin/catalog/sales-lenses";
import type { CatalogSegmentItem } from "@/lib/admin/catalog/types";
import type { AdminSalesLensCounts } from "@/lib/data/http/admin-sales-summary.server";

/**
 * Attach aggregate lens tab badges from admin sales summary counts. Every tab shows its count,
 * zero included, so an empty tab reads as empty and not as unknown. Without counts (the summary
 * could not be read) no tab shows one, so a failure never reads as zero.
 */
export function applySalesLensBadges(
  lenses: readonly CatalogSegmentItem[],
  counts: AdminSalesLensCounts | null,
): CatalogSegmentItem[] {
  if (!counts) return [...lenses];
  return lenses.map((lens) => ({ ...lens, badge: counts[lens.id as SaleLensId] }));
}
