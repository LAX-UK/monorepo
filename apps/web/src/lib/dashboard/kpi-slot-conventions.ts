/**
 * Dashboard KPI secondary slot conventions:
 * - `delta` / structured delta fields → status or numeric change
 * - `compareHint` → timeframe, scope, or supporting context ("All time", "On this page")
 * - `trend` → the recent series behind the number (the cell draws the sparkline)
 *
 * Pages with active filters should pass compareHint when filtered count differs from total
 * (portfolio, overview KPI rows, in-sale metrics).
 */
import type { KpiTileLike } from "@auction/staff-ui";

export type DashboardKpiSecondarySlots = Pick<
  KpiTileLike,
  "delta" | "deltaTone" | "deltaDirection" | "deltaPercent" | "compareHint"
>;

/** Returns a compareHint slot for KPI tiles (scope, timeframe, or filter context). */
export function kpiCompareHint(hint: string): Pick<KpiTileLike, "compareHint"> {
  return { compareHint: hint };
}
