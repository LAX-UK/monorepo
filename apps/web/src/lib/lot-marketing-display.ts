import { type AtgLotFacts, isAtgRunLot } from "@/lib/catalog/atg-lot-result";
import { formatEstimateRange, formatEstimateRangeWhole } from "@/lib/format-currency";
import type { CatalogLotVM } from "@auction/types";

/**
 * One-line pre-sale estimate for cards and rails; returns null when absent. A lot run on ATG shows
 * it in whole units, like its hammer; every other lot keeps the figure with pennies.
 */
export function lotEstimateLine(
  auction: Pick<CatalogLotVM, "marketingDetails"> & AtgLotFacts,
): string | null {
  if (isAtgRunLot(auction)) return lotEstimateLineWhole(auction);
  const est = auction.marketingDetails?.estimate;
  if (!est?.low || !est?.high) return null;
  try {
    return formatEstimateRange(est);
  } catch {
    return null;
  }
}

/** The estimate in whole units, as a lot run on ATG shows it beside its hammer; null when absent. */
export function lotEstimateLineWhole(
  auction: Pick<CatalogLotVM, "marketingDetails">,
): string | null {
  const est = auction.marketingDetails?.estimate;
  if (!est?.low || !est?.high) return null;
  const line = formatEstimateRangeWhole(est);
  return line === "—" ? null : line;
}
