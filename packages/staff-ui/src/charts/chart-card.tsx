import { ScrollRow } from "@auction/ui/components/scroll-row";
import { type LinkComponent, PlainLink, Skeleton } from "@auction/ui/lax";
import { Table2 } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/cn.js";
import { PLOT_HEIGHT } from "./trend-chart.js";

export type LegendEntry = {
  label: string;
  /** How the mark looks: the ink line, the dashed ghost, a filled swatch, an outline, a 1px tick. */
  mark: "line" | "ghost" | "ink" | "subtle" | "outline" | "tick";
};

export type ChartFilter = {
  label: string;
  href: string;
  current?: boolean;
  /** A count after the label, for a department filter: "Watches 12". */
  count?: number;
};

export type ChartCardState = "ready" | "loading" | "empty" | "error";

const MARK: Record<LegendEntry["mark"], React.ReactNode> = {
  line: <span className="block h-0 w-4 border-t-[1.5px] border-staff-ink" />,
  ghost: <span className="block h-0 w-4 border-t-[1.5px] border-dashed border-staff-subtle" />,
  ink: <span className="block size-2.5 rounded-staff-xs bg-staff-ink" />,
  subtle: <span className="block size-2.5 rounded-staff-xs bg-staff-subtle" />,
  outline: <span className="block size-2.5 rounded-staff-xs border border-staff-line-strong" />,
  tick: <span className="block h-3 w-px bg-staff-fg" />,
};

export type ChartCardProps = {
  title: string;
  /** What the figures cover, under the title: "Last 30 days, by day". */
  caption?: React.ReactNode;
  /** Marks in the header, beside the title. */
  legend?: readonly LegendEntry[];
  /** Filters are links, kept in the URL; the current one carries aria-current. */
  filters?: readonly ChartFilter[];
  filterLabel?: string;
  /** Show the "Show as table" button. Leave off for bars that are already rows of text. */
  tableToggle?: boolean;
  state?: ChartCardState;
  /**
   * The loading placeholder's shape, at the size of the thing it becomes. The empty and error
   * bodies are as tall as this skeleton, so a block never changes height between states.
   */
  skeleton?: "plot" | "bars" | "rows" | "stages";
  /** Rows of a "bars" or "rows" skeleton; plot height follows the screen. */
  skeletonRows?: number;
  /** First line of the empty state. Default "No trend yet". */
  emptyText?: string;
  /** Second line of the empty state. Default "The chart starts after the first sale closes." with the default first line, otherwise none. */
  emptyDetail?: string;
  /** First line of the error state. Default "<title> couldn't load". */
  errorText?: string;
  /** Second line of the error state. Default "The figures above are up to date." */
  errorDetail?: string;
  /** "Try again" control for the error state and the failed refresh. */
  retry?: React.ReactNode;
  /** "14:30", shown as "· updated 14:30" once the figures are more than a minute old. */
  updated?: string;
  /** A refresh failed: the figures stay, with "Couldn't refresh · showing 14:25 · Try again". */
  refreshFailed?: { shown: string };
  /** A new period is loading: the old figures stay at 60% and the card is busy. */
  busy?: boolean;
  Link?: LinkComponent;
  children?: React.ReactNode;
  className?: string;
};

function Filters({
  filters,
  label,
  Link,
}: {
  filters: readonly ChartFilter[];
  label: string;
  Link: LinkComponent;
}) {
  return (
    // The kit's scroll row: it fades the edge that hides more, so a filter that scrolls reads so.
    <ScrollRow
      as="nav"
      aria-label={label}
      className="-mx-1 flex max-w-full min-w-0 items-center gap-0.5 px-1 max-sm:order-3 max-sm:w-full"
    >
      {filters.map((filter) => (
        <Link
          key={filter.href}
          href={filter.href}
          {...(filter.current ? { "aria-current": "true" as const } : {})}
          className={cn(
            "inline-flex h-7 shrink-0 items-center gap-1 rounded-staff-sm px-2.5 text-staff-xs font-medium whitespace-nowrap transition-colors outline-none pointer-coarse:h-11 pointer-coarse:px-3 focus-visible:outline-2 focus-visible:outline-staff-focus focus-visible:outline-solid",
            filter.current
              ? "bg-staff-neutral-bg text-staff-fg"
              : "text-staff-muted hover:bg-staff-hover hover:text-staff-fg",
          )}
        >
          {filter.label}
          {filter.count !== undefined ? (
            <span className="tabular-nums text-staff-subtle">{filter.count}</span>
          ) : null}
        </Link>
      ))}
    </ScrollRow>
  );
}

type SkeletonShape = NonNullable<ChartCardProps["skeleton"]>;

/**
 * The height of the skeleton of `shape`, as classes and the row count it reads, for the empty and
 * error bodies to match. A plot is 264px (232px on a phone, with the readout above it); bars are
 * 24px of header (none on a phone) and a 40px row each (68px on a phone); rows are the same
 * without the header; stages are two groups of title, bar and three 44px rows, 360px.
 */
function bodyMinHeight(shape: SkeletonShape, rows: number) {
  const style = { "--chart-rows": rows } as React.CSSProperties;
  switch (shape) {
    case "plot":
      return { className: "min-h-66 max-sm:min-h-58" };
    case "stages":
      return { className: "min-h-90" };
    case "bars":
      return {
        className:
          "min-h-[calc(1.5rem_+_var(--chart-rows)_*_2.5rem)] max-[640px]:min-h-[calc(var(--chart-rows)_*_4.25rem)]",
        style,
      };
    case "rows":
      return {
        className:
          "min-h-[calc(var(--chart-rows)_*_2.5rem)] max-[640px]:min-h-[calc(var(--chart-rows)_*_4.25rem)]",
        style,
      };
  }
}

function ChartSkeleton({
  shape,
  rows,
}: { shape: "plot" | "bars" | "rows" | "stages"; rows: number }) {
  if (shape === "plot") {
    // A plot's skeleton has its base line and three gridlines, at the plot's own height, and the
    // phone readout's two lines above it.
    return (
      <div aria-hidden data-chart-skeleton="plot" className="flex flex-col">
        <div className="mb-2 hidden h-10 flex-col justify-center gap-1 max-sm:flex">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-4 w-32" />
        </div>
        <div className="grid grid-cols-[44px_minmax(0,1fr)] gap-x-2">
          <div className={cn("relative", PLOT_HEIGHT)}>
            {[0, 50, 100].map((top) => (
              <span
                key={top}
                className="absolute right-0 -translate-y-1/2"
                style={{ top: `${top}%` }}
              >
                <Skeleton className="h-3 w-8" />
              </span>
            ))}
          </div>
          <div className={cn("relative", PLOT_HEIGHT)}>
            <span className="absolute inset-x-0 top-0 border-t border-staff-line" />
            <span className="absolute inset-x-0 top-1/2 border-t border-staff-line" />
            <span className="absolute inset-x-0 bottom-0 border-t border-staff-line-strong" />
          </div>
          <span />
          <div className="mt-2 flex h-4 justify-between">
            <Skeleton className="h-3 w-10" />
            <Skeleton className="h-3 w-10" />
            <Skeleton className="h-3 w-10 max-sm:hidden" />
            <Skeleton className="h-3 w-10" />
          </div>
        </div>
      </div>
    );
  }
  if (shape === "stages") {
    // Two groups: a title, the bar, then three 44px rows each.
    return (
      <div aria-hidden data-chart-skeleton="stages" className="flex flex-col gap-6">
        {["buyers", "sellers"].map((group) => (
          <div key={group}>
            <Skeleton className="mb-2 h-4 w-24" />
            <Skeleton className="h-2 w-full" />
            <div className="mt-1 flex flex-col">
              {["a", "b", "c"].map((row) => (
                <div
                  key={row}
                  className="flex h-11 items-center gap-3 border-t border-staff-line-subtle px-2 first:border-t-0"
                >
                  <Skeleton className="size-2" />
                  <Skeleton className="h-3 flex-1" />
                  <Skeleton className="h-3 w-12" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div aria-hidden data-chart-skeleton={shape} className="flex flex-col">
      {shape === "bars" ? <div className="h-6 max-[640px]:hidden" /> : null}
      {Array.from({ length: rows }, (_, index) => `row-${index}`).map((key) => (
        <div
          key={key}
          className="flex h-10 items-center gap-3 border-t border-staff-line-subtle px-2 first:border-t-0 max-[640px]:h-17"
        >
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-2 flex-1" />
          <Skeleton className="h-3 w-10" />
        </div>
      ))}
    </div>
  );
}

/**
 * The frame every chart sits in: title and legend in the header, filters as links, the table
 * toggle, then the chart, with a caption for how fresh it is. One component owns every state a
 * chart can be in, each at the chart's own height, so a block never jumps: loading (a skeleton
 * of the final shape), empty ("No trend yet"), error (with Try again), and, with figures on the
 * screen, stale ("· updated 14:30"), a failed refresh (figures kept, "Couldn't refresh · showing
 * 14:25 · Try again") and busy (the old figures at 60% while a new period loads). A chart the
 * person may not see is not rendered at all: leave the card out, do not blur it.
 */
export function ChartCard({
  title,
  caption,
  legend,
  filters,
  filterLabel = "Filter",
  tableToggle = true,
  state = "ready",
  skeleton = "plot",
  skeletonRows = 5,
  emptyText,
  emptyDetail,
  errorText = `${title} couldn't load`,
  errorDetail = "The figures above are up to date.",
  retry,
  updated,
  refreshFailed,
  busy = false,
  Link = PlainLink,
  children,
  className,
}: ChartCardProps) {
  const headingId = `chart-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const ready = state === "ready";
  const emptyLine = emptyText ?? "No trend yet";
  const emptyMore =
    emptyDetail ?? (emptyText === undefined ? "The chart starts after the first sale closes." : "");
  const body = bodyMinHeight(skeleton, skeletonRows);
  return (
    <section
      data-chart=""
      data-chart-state={state}
      aria-labelledby={headingId}
      aria-busy={busy || state === "loading" || undefined}
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-staff-lg border border-staff-line bg-staff-surface p-4",
        className,
      )}
    >
      <header className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1 max-sm:order-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
            <h3 id={headingId} className="text-staff-md font-semibold text-staff-fg">
              {title}
            </h3>
            {legend && legend.length > 0 ? (
              <ul className="m-0 flex list-none flex-wrap items-center gap-x-3 gap-y-1 p-0 text-staff-xs text-staff-muted">
                {legend.map((entry) => (
                  <li key={entry.label} className="flex items-center gap-1.5">
                    <span aria-hidden className="flex items-center">
                      {MARK[entry.mark]}
                    </span>
                    {entry.label}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <p className="m-0 min-h-4 text-staff-xs text-staff-muted">
            {caption}
            {refreshFailed ? (
              <output>
                {caption ? " · " : ""}
                Couldn't refresh · showing {refreshFailed.shown}
                {retry ? <> · {retry}</> : null}
              </output>
            ) : updated ? (
              <>
                {caption ? " · " : ""}updated {updated}
              </>
            ) : null}
          </p>
        </div>
        <div className="contents">
          {filters && filters.length > 0 ? (
            <Filters filters={filters} label={filterLabel} Link={Link} />
          ) : null}
          {tableToggle ? (
            <button
              type="button"
              data-chart-toggle=""
              aria-pressed="false"
              disabled={!ready}
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-staff-sm border border-staff-control-border max-sm:order-2 px-2.5 text-staff-xs font-medium text-staff-fg transition-colors outline-none hover:bg-staff-hover pointer-coarse:h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-staff-focus focus-visible:outline-solid aria-pressed:bg-staff-neutral-bg disabled:text-staff-disabled disabled:hover:bg-transparent"
            >
              <Table2 aria-hidden className="size-3.5" />
              <span data-chart-toggle-label="">Show as table</span>
            </button>
          ) : null}
        </div>
      </header>
      {state === "loading" ? (
        <ChartSkeleton shape={skeleton} rows={skeletonRows} />
      ) : state === "empty" ? (
        <div
          className={cn(
            "flex flex-col items-center justify-center gap-1 rounded-staff-md bg-staff-sunken px-4 text-center text-staff-sm text-staff-muted",
            body.className,
          )}
          style={body.style}
        >
          <p className="m-0 font-medium text-staff-fg">{emptyLine}</p>
          {emptyMore ? <p className="m-0">{emptyMore}</p> : null}
        </div>
      ) : state === "error" ? (
        <div
          role="alert"
          className={cn(
            "flex flex-col items-center justify-center gap-1 rounded-staff-md bg-staff-sunken px-4 text-center text-staff-sm text-staff-fg",
            body.className,
          )}
          style={body.style}
        >
          <p className="m-0 font-medium">{errorText}</p>
          <p className="m-0 text-staff-muted">{errorDetail}</p>
          {retry}
        </div>
      ) : (
        <div className={cn("min-w-0 transition-opacity", busy && "opacity-60")}>{children}</div>
      )}
    </section>
  );
}
