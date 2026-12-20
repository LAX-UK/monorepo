import type { KpiRowTile } from "@/lib/admin/kpi-row-tile.types";
import { type AccentTrack, accentHeroBorderClass } from "@/lib/dashboard/accent-track";
import { type KpiTileLike, metricCellFromKpiTile } from "@auction/staff-ui";
import { MetricCell } from "@auction/ui/lax/metric-cell";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

export type { KpiRowTile };

export type KpiRowProps = {
  tiles: readonly KpiRowTile[];
  /** Hero row gets focal elevation (shadow-lg wrapper). */
  variant?: "default" | "hero";
  /** When true, skip outer chrome (for use inside OverviewHeroBand). */
  embedded?: boolean;
  columns?: 3 | 4 | 5 | 6;
  track?: AccentTrack;
  className?: string;
  /** Extra responsive grid classes merged into the underlying grid. */
  stripClassName?: string;
  "aria-label"?: string;
};

/** The cell's plain-text label: a tile's label may be a node, which a cell cannot show. */
function tileLike(tile: KpiRowTile, index: number): KpiTileLike {
  const { label, id, ...rest } = tile;
  return {
    ...rest,
    id: id ?? `kpi-${index}`,
    label: typeof label === "string" ? label : `Figure ${index + 1}`,
  };
}

/** Unified KPI row for dashboard and admin: the tiles as the kit's `MetricCell`s in one card. */
export function KpiRow({
  tiles,
  variant = "default",
  embedded = false,
  columns = 4,
  track = "buying",
  className,
  stripClassName,
  "aria-label": ariaLabel = "Summary at a glance",
}: KpiRowProps) {
  const columnClass =
    columns === 6
      ? "md:grid-cols-3 lg:grid-cols-6 xl:grid-cols-6"
      : columns === 5
        ? "md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
        : columns === 3
          ? "md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3"
          : "md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-4";

  const showHeroChrome = variant === "hero" && !embedded;
  const odd = tiles.length % 2 === 1;

  return (
    <section
      aria-label={ariaLabel}
      className={cn(
        showHeroChrome &&
          cn(
            "rounded-lax-card border bg-lax-surface p-4 shadow-lax-md sm:p-5",
            accentHeroBorderClass(track),
          ),
        className,
      )}
    >
      <div
        className={cn(
          "grid grid-cols-2 gap-px overflow-hidden rounded-lax-card border border-lax-line bg-lax-line-subtle",
          columnClass,
          stripClassName,
        )}
      >
        {tiles.map((tile, index) => {
          const item = metricCellFromKpiTile(tileLike(tile, index));
          return (
            <div
              key={item.id}
              data-kpi-tile-index={index}
              className={cn(
                "flex min-w-0 bg-lax-surface",
                // The last of an odd number spans the phone row, so no row ends in a gap.
                odd && index === tiles.length - 1 && "col-span-2 md:col-span-1",
              )}
            >
              <MetricCell item={item} Link={Link} className="w-full" />
            </div>
          );
        })}
      </div>
    </section>
  );
}
