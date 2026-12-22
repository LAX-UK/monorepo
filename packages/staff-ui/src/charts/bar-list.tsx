import { type LinkComponent, Meter, PlainLink } from "@auction/ui/lax";
import { ChevronRight } from "lucide-react";
import { cn } from "../lib/cn.js";
import type { MetricChange } from "./metrics.js";
import { KpiChange } from "./staff-kpi-tile.js";

export type BarListRow = {
  id: string;
  /** "Watches". Departments are named, never colour-coded. */
  name: string;
  /** Sell-through, 0..100. Null when no lot has closed: "No lots closed" replaces the bar. */
  percent: number | null;
  sold: number;
  offered: number;
  bidsPerLot: number | null;
  /** The sell-through's change against the period before, from `metricChange`. */
  change?: MetricChange | null;
  /** Lots filtered to this department and period. */
  href: string;
};

const COLUMNS =
  "grid grid-cols-[160px_minmax(0,1fr)_48px_112px_96px] items-center gap-3 max-[640px]:grid-cols-[minmax(0,1fr)_auto] max-[640px]:gap-x-3 max-[640px]:gap-y-1";

const number = new Intl.NumberFormat("en-GB");
const oneDecimal = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 1,
  minimumFractionDigits: 1,
});

/**
 * One row per department, in the order the caller gives (one registry, one order): a sell-through
 * bar, the percentage, lots sold of offered and bids per lot, with the change against the period
 * before and the house average as a 1px tick on every bar. Each row is a 44px link to the list
 * behind it. At 640px and below a row is two lines: the name (which wraps rather than truncates)
 * with the percentage beside it, then the bar and the counts. A department with no closed lot
 * says "No lots closed" and nothing else.
 */
export function BarList({
  rows,
  houseAverage,
  label,
  Link = PlainLink,
  className,
}: {
  rows: readonly BarListRow[];
  /** The house's sell-through, 0..100, drawn as a tick on each bar. */
  houseAverage?: number | null;
  /** Accessible name of the list: "Sell-through by department". */
  label: string;
  Link?: LinkComponent;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <div
        aria-hidden
        className={cn(COLUMNS, "px-2 pb-2 text-staff-xs text-staff-muted max-[640px]:hidden")}
      >
        <span>Department</span>
        <span>Sell-through</span>
        <span />
        <span>Lots sold</span>
        <span>Bids per lot</span>
      </div>
      <ul aria-label={label} className="m-0 flex list-none flex-col p-0">
        {rows.map((row) => {
          const hasBar = row.percent !== null;
          return (
            <li
              key={row.id}
              className="[&:not(:first-child)]:shadow-[inset_0_1px_0_var(--color-staff-line-subtle)]"
            >
              <Link
                href={row.href}
                className={cn(
                  COLUMNS,
                  "h-10 rounded-staff-sm px-2 py-1 pointer-coarse:min-[641px]:min-h-11 max-[640px]:h-auto max-[640px]:min-h-17 text-staff-sm text-staff-fg transition-colors outline-none hover:bg-staff-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-staff-focus focus-visible:outline-solid",
                )}
              >
                <span className="contents max-[640px]:col-span-2 max-[640px]:row-start-1 max-[640px]:flex max-[640px]:items-start max-[640px]:gap-3">
                  <span className="flex min-w-0 flex-col min-[641px]:col-start-1 min-[641px]:row-start-1 max-[640px]:flex-1">
                    <span
                      className="truncate font-medium max-[640px]:overflow-visible max-[640px]:text-clip max-[640px]:whitespace-normal"
                      title={row.name}
                    >
                      {row.name}
                    </span>
                    {row.change ? <KpiChange change={row.change} /> : null}
                  </span>
                  <span className="text-right font-medium tabular-nums min-[641px]:col-start-3 min-[641px]:row-start-1 max-[640px]:shrink-0">
                    {hasBar ? (
                      <>
                        {Math.round(row.percent ?? 0)}%
                        <span className="sr-only"> sell-through</span>
                      </>
                    ) : null}
                  </span>
                </span>
                <span className="min-w-0 min-[641px]:col-start-2 min-[641px]:row-start-1 max-[640px]:col-start-1 max-[640px]:row-start-2">
                  {hasBar ? (
                    <span aria-hidden className="relative block">
                      <Meter
                        value={row.percent ?? 0}
                        label={`${row.name} sell-through`}
                        className="h-2 bg-staff-neutral-bg shadow-[inset_0_0_0_1px_var(--color-staff-line)] [&>div]:bg-staff-ink!"
                      />
                      {houseAverage !== null && houseAverage !== undefined ? (
                        <span
                          data-house-average=""
                          className="absolute -top-0.5 -bottom-0.5 w-px bg-staff-fg"
                          style={{ left: `${Math.min(100, Math.max(0, houseAverage))}%` }}
                        />
                      ) : null}
                    </span>
                  ) : (
                    <span className="text-staff-xs text-staff-muted">No lots closed</span>
                  )}
                </span>
                <span className="tabular-nums text-staff-muted min-[641px]:col-start-4 min-[641px]:row-start-1 max-[640px]:col-start-2 max-[640px]:row-start-2 max-[640px]:text-right">
                  {hasBar ? (
                    <>
                      {number.format(row.sold)} of {number.format(row.offered)}
                      <span className="sr-only"> lots sold</span>
                      <span className="hidden max-[640px]:inline" aria-hidden>
                        {" "}
                        lots
                        {row.bidsPerLot !== null
                          ? ` · ${oneDecimal.format(row.bidsPerLot)} bids`
                          : ""}
                      </span>
                    </>
                  ) : null}
                </span>
                <span className="flex items-center justify-between gap-1 tabular-nums text-staff-muted min-[641px]:col-start-5 min-[641px]:row-start-1 max-[640px]:sr-only">
                  <span>
                    {hasBar ? (
                      <>
                        {row.bidsPerLot !== null ? oneDecimal.format(row.bidsPerLot) : "—"}
                        <span className="sr-only"> bids per lot</span>
                      </>
                    ) : null}
                  </span>
                  <ChevronRight aria-hidden className="size-3.5 shrink-0 text-staff-subtle" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
