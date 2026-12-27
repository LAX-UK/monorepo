import {
  type LinkComponent,
  PlainLink,
  Skeleton,
  Sparkline,
  sparklinePoints,
} from "@auction/ui/lax";
import { ArrowDown, ArrowUp, ChevronRight, Minus } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/cn.js";
import { type MetricChange, type MetricDefinition, formatMetricValue } from "./metrics.js";

const SPARK_WIDTH = 88;
const SPARK_WIDTH_PHONE = 56;
const SPARK_HEIGHT = 24;
const SPARK_PAD = 3;
/** Rates and balances are fitted so the line never touches the box: 15% of the range, either side. */
const HEADROOM = 0.15;

/**
 * A running total starts at zero and ends where the tile's number does, so it keeps the shared
 * Sparkline (zero baseline, soft fill). Anything else (a rate, a balance, a days measure) is
 * fitted to its own range with headroom and no fill, so a flat-looking 62% does not become a
 * mountain.
 */
export function isRunningTotal(metric: Pick<MetricDefinition, "kind" | "unit">): boolean {
  return metric.kind === "flow" && (metric.unit === "pence" || metric.unit === "count");
}

function FittedSpark({
  values,
  width,
  className,
}: {
  values: readonly number[];
  width: number;
  className?: string;
}) {
  // The x positions are the shared sparkline's; only the vertical fit differs.
  const base = sparklinePoints(values, width, SPARK_HEIGHT);
  if (base.length === 0) return null;
  const series = values.filter((value) => Number.isFinite(value));
  const low = Math.min(...series);
  const range = Math.max(...series) - low;
  const inner = SPARK_HEIGHT - SPARK_PAD * 2;
  const points = base.map(([x], index) => {
    const share =
      range === 0 ? 0.5 : HEADROOM + (1 - HEADROOM * 2) * (((series[index] ?? low) - low) / range);
    return [x, Number((SPARK_PAD + inner - share * inner).toFixed(2))] as const;
  });
  const last = points[points.length - 1] as readonly [number, number];
  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: decorative; the tile states the number and its change in words
    <svg
      aria-hidden
      focusable="false"
      width={width}
      height={SPARK_HEIGHT}
      viewBox={`0 0 ${width} ${SPARK_HEIGHT}`}
      className={cn("block overflow-visible text-staff-ink", className)}
    >
      <path
        d={points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x} ${y}`).join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={last[0]} cy={last[1]} r={2} fill="currentColor" />
    </svg>
  );
}

/**
 * The tile's sparkline at its spec size: 88 wide, 56 on a phone. It never scales down. Hiding is
 * content-based: the value row is a single-line flex-wrap row, so a spark that does not fit beside
 * the value wraps onto a second line the row clips; the change row still states the trend in words.
 *
 * Two SVGs are rendered (one is display:none at any breakpoint) because a single SVG scaled from
 * 88 to 56 wide would squash the end dot into an ellipse and thin the stroke; each size is drawn
 * at its own width so the dot stays round.
 */
export function KpiSpark({
  metric,
  values,
}: {
  metric: Pick<MetricDefinition, "kind" | "unit">;
  values: readonly number[];
}) {
  const series = values.filter((value) => Number.isFinite(value));
  if (series.length < 2) return null;
  // A series that never moves is drawn as a calm line across the middle. The running-total
  // sparkline measures from zero, which would pin it to the top edge (or the floor).
  const steady = series.every((value) => value === series[0]);
  if (isRunningTotal(metric) && !steady) {
    return (
      <>
        <Sparkline
          values={values}
          width={SPARK_WIDTH_PHONE}
          height={SPARK_HEIGHT}
          className="shrink-0 sm:hidden"
        />
        <Sparkline
          values={values}
          width={SPARK_WIDTH}
          height={SPARK_HEIGHT}
          className="shrink-0 max-sm:hidden"
        />
      </>
    );
  }
  return (
    <>
      <FittedSpark values={values} width={SPARK_WIDTH_PHONE} className="shrink-0 sm:hidden" />
      <FittedSpark values={values} width={SPARK_WIDTH} className="shrink-0 max-sm:hidden" />
    </>
  );
}

const ARROW = { up: ArrowUp, down: ArrowDown, flat: Minus } as const;

const changeColour = {
  good: "text-staff-success-fg",
  bad: "text-staff-danger-fg",
  neutral: "text-staff-muted",
} as const;

/**
 * The change as words and an arrow, never colour alone: green when the move is good news and red
 * when it is bad, whichever way it points; no chip, no amber. Screen readers get "Up 21%, better".
 */
export function KpiChange({
  change,
  basis,
}: {
  change: MetricChange;
  basis?: string | undefined;
}) {
  const Arrow = ARROW[change.direction];
  return (
    <span
      data-kpi-change={change.direction}
      data-tone={change.tone}
      title={basis ? `${change.exact} ${basis}` : change.exact}
      className="flex min-w-0 items-center gap-1 text-staff-xs"
    >
      <span
        className={cn(
          "flex shrink-0 items-center gap-0.5 font-medium tabular-nums",
          changeColour[change.tone],
        )}
      >
        <Arrow aria-hidden className="size-3" strokeWidth={2.25} />
        <span aria-hidden>{change.direction === "flat" ? "No change" : change.text}</span>
      </span>
      <span className="sr-only">
        {change.spoken}
        {basis ? ` ${basis}` : ""}
      </span>
      {basis ? (
        <span aria-hidden className="min-w-0 truncate text-staff-muted max-sm:hidden">
          {basis}
        </span>
      ) : null}
    </span>
  );
}

export type StaffKpiTileProps = {
  metric: MetricDefinition;
  /** Null while unknown. A failed or missing figure shows "—", never 0. */
  value: number | null;
  /** From `metricChange`; leave out when there is nothing to compare with. */
  change?: MetricChange | null;
  /** The sparkline's series, oldest first: running totals for a flow, one value per point otherwise. */
  series?: readonly number[];
  /** What the change is measured against: "vs previous 30 days". */
  basis?: string;
  /** The fourth row: who acts, or the qualifier ("12 on ATG"). One line. */
  context?: React.ReactNode;
  /** The list behind the number. The whole tile becomes the link. */
  href?: string;
  Link?: LinkComponent;
  state?: "ready" | "loading" | "error";
  /** Beside "Couldn't load" in the error state: a Try again control. */
  errorAction?: React.ReactNode;
  className?: string;
};

/** The tile's frame: 112px tall (104 on a phone) in every state, so a block never changes height. */
const FRAME =
  "@container relative flex h-28 min-w-0 flex-col justify-between rounded-staff-lg border border-staff-line bg-staff-surface px-3 py-3 max-sm:h-26 sm:px-4";

/**
 * One KPI: four fixed rows (label, value with sparkline, change, context), 112px tall. The value
 * is Montserrat 24/32 (20/28 on a phone) in tabular figures; money is compact with its exact
 * amount for hover and screen readers. A "balance" says "now" beside its label; a "flow" is
 * over the period. Every state (loading, failed, ready) has the same size.
 */
export function StaffKpiTile({
  metric,
  value,
  change,
  series,
  basis,
  context,
  href,
  Link = PlainLink,
  state = "ready",
  errorAction,
  className,
}: StaffKpiTileProps) {
  if (state === "loading") {
    return (
      <div aria-hidden data-kpi-tile="loading" className={cn(FRAME, className)}>
        <Skeleton className="h-3 w-20" />
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-14 max-sm:w-10" />
        </div>
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-3 w-16" />
      </div>
    );
  }
  const failed = state === "error";
  const shown = failed ? { text: "—", exact: "No data" } : formatMetricValue(metric, value);
  const missing = failed || value === null || !Number.isFinite(value);
  const linked = Boolean(href) && !failed;
  return (
    <div
      data-kpi-tile={failed ? "error" : "ready"}
      data-kind={metric.kind}
      className={cn(
        FRAME,
        linked &&
          "transition-colors hover:bg-staff-hover has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-staff-focus has-[a:focus-visible]:outline-solid",
        className,
      )}
    >
      <div className="flex h-4 min-w-0 items-center gap-1.5 text-staff-xs text-staff-muted">
        <span className="min-w-0 truncate" title={metric.label}>
          {metric.label}
        </span>
        {metric.kind === "balance" ? (
          <span className="shrink-0 rounded-staff-xs bg-staff-neutral-bg px-1 text-staff-2xs text-staff-neutral-fg max-sm:hidden">
            now
          </span>
        ) : null}
        {linked ? (
          <ChevronRight
            aria-hidden
            className="ml-auto size-3 shrink-0 text-staff-subtle max-sm:hidden"
          />
        ) : null}
      </div>
      <div className="flex h-8 min-w-0 flex-wrap items-center gap-x-2 overflow-hidden max-sm:h-7">
        {/* The value keeps its natural width and the sparkline wraps out of sight when it does not fit; the value only truncates (exact amount in the title) when it alone exceeds the tile. */}
        <span
          title={missing ? undefined : shown.exact}
          className="max-w-full shrink-0 truncate font-staff-display text-staff-xl font-semibold tabular-nums lining-nums text-staff-fg sm:text-lax-24"
        >
          {linked && href ? (
            <Link
              href={href}
              className="outline-none after:absolute after:inset-0 after:rounded-staff-lg after:content-['']"
            >
              <span className="sr-only">{metric.label}: </span>
              <span aria-hidden={shown.exact !== shown.text || undefined}>{shown.text}</span>
              {shown.exact !== shown.text ? <span className="sr-only">{shown.exact}</span> : null}
              {metric.kind === "balance" ? <span className="sr-only"> now</span> : null}
            </Link>
          ) : (
            <>
              <span aria-hidden={shown.exact !== shown.text || undefined}>{shown.text}</span>
              {shown.exact !== shown.text ? <span className="sr-only">{shown.exact}</span> : null}
              {missing ? <span className="sr-only">, couldn't load</span> : null}
            </>
          )}
        </span>
        {!missing && series ? (
          <span className="ml-auto flex shrink-0 items-center">
            <KpiSpark metric={metric} values={series} />
          </span>
        ) : null}
      </div>
      <div className="flex h-4 min-w-0 items-center">
        {!missing && change ? <KpiChange change={change} basis={basis} /> : null}
      </div>
      <div
        className={cn(
          "relative flex h-4 min-w-0 items-center gap-1 text-staff-xs text-staff-muted",
          failed && "z-10",
        )}
      >
        {failed ? (
          <>
            <span className="truncate">Couldn't load</span>
            {errorAction}
          </>
        ) : (
          <>
            {metric.kind === "balance" ? (
              // On a phone the label gets the whole row, so the chip sits here instead.
              <span
                aria-hidden
                className="shrink-0 rounded-staff-xs bg-staff-neutral-bg px-1 text-staff-2xs text-staff-neutral-fg sm:hidden"
              >
                now
              </span>
            ) : null}
            <span className="truncate" title={typeof context === "string" ? context : undefined}>
              {context}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
