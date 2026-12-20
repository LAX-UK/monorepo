import type { KpiTileLike } from "@auction/staff-ui";

/** The sparkline tones a KPI tile can ask for; the tile renderer maps each to a colour. */
export type KpiTrendTone =
  | "primary"
  | "lot-orange"
  | "live-red"
  | "secondary"
  | "product-accent"
  | "info"
  | "success"
  | "accent-gold"
  | "muted";

/**
 * KPI tile contract for admin/dashboard summary rows. It is the `KpiTileLike` the kit's
 * `metricCellFromKpiTile` reads (the `id` is optional here and given by the row), plus the fields
 * only the older tile renderer uses.
 */
export type KpiRowTile = Omit<KpiTileLike, "id"> & {
  id?: string;
  trendTone?: KpiTrendTone;
  emphasize?: boolean;
  variant?: "default" | "dashboard";
};
