import type { LotLensId } from "@/lib/admin/catalog/lots-lenses";
import type { CatalogSegmentItem } from "@/lib/admin/catalog/types";
import type { AdminLotsLensCounts } from "@/lib/data/http/admin-lots-summary.server";

/**
 * Attach aggregate lens tab badges from admin lots summary counts, as Sales does: every tab shows
 * its count, zero included, so an empty tab reads as empty and not as unknown. Without counts (the
 * summary could not be read) no tab shows one, so a failure never reads as zero. The withdrawal
 * requests tab is not in the summary; it carries its own count.
 */
export function applyLotsLensBadges(
  lenses: readonly CatalogSegmentItem[],
  counts: AdminLotsLensCounts | null,
): CatalogSegmentItem[] {
  if (!counts) return [...lenses];
  return lenses.map((lens) =>
    lens.id === "withdrawals"
      ? lens
      : { ...lens, badge: counts[lens.id as Exclude<LotLensId, "withdrawals">] },
  );
}
