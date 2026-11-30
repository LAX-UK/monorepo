import { isAtgRunLot } from "@/lib/catalog/is-atg-run-lot";
import {
  formatEstimateRange,
  formatEstimateRangeWhole,
  formatWholeMoney,
} from "@/lib/format-currency";
import type { CatalogLotVM } from "@auction/types";

/** One-line pre-sale estimate for cards and rails, in whole pounds ("£4,000 – £6,000"); null when absent. */
export function lotEstimateLine(auction: Pick<CatalogLotVM, "marketingDetails">): string | null {
  const est = auction.marketingDetails?.estimate;
  if (!est?.low || !est?.high) return null;
  try {
    const low = formatWholeMoney(est.low, est.currency);
    const high = formatWholeMoney(est.high, est.currency);
    return low === "—" || high === "—" ? null : `${low} – ${high}`;
  } catch {
    return null;
  }
}

/**
 * An estimate range for a page figure. A lot run on ATG shows whole pounds on every surface (the
 * catalogue's estimate is a round figure, and its own price lines are whole pounds); any other
 * lot keeps the pence.
 */
export function formatLotEstimateRange(
  est: { low: string; high: string; currency: string },
  lot: { atgSaleState?: unknown },
): string {
  return isAtgRunLot(lot) ? formatEstimateRangeWhole(est) : formatEstimateRange(est);
}
