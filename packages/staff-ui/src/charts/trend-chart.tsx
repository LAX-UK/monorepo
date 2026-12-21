import { cn } from "../lib/cn.js";
import { axisTicks, linePath, lineShare, niceMax, pct, spoken } from "./chart-geometry.js";
import { formatCompactMoney, formatExactMoney, metricChange } from "./metrics.js";

export type ValueFormat = {
  /** The y-axis label and the headline: "£412k". */
  compact: (value: number) => string;
  /** The tooltip, the table and the screen reader: "£412,380". */
  exact: (value: number) => string;
  /** Whole numbers only: the scale then halves to a whole middle line. */
  integer?: boolean;
};

/** Amounts in pence: compact on the axis, whole pounds in the tooltip and table. */
export const MONEY_FORMAT: ValueFormat = { compact: formatCompactMoney, exact: formatExactMoney };

/** Counts: the same figure in both places, grouped. */
export const COUNT_FORMAT: ValueFormat = {
  compact: (value) => new Intl.NumberFormat("en-GB").format(Math.round(value)),
  exact: (value) => new Intl.NumberFormat("en-GB").format(Math.round(value)),
  integer: true,
};

export type TrendPoint = {
  /** The tooltip's heading: "Day 12 · Thu 3 Dec". */
  heading: string;
  /** The x label under the axis: "3 Dec". */
  tick: string;
  value: number;
  /** The previous period's value for the same day number; null when it has none. */
  ghostValue?: number | null;
  /** The previous period's date: "Tue 3 Nov". */
  ghostLabel?: string;
  /** One more fact for the tooltip: "Sales closed 3". */
  note?: string;
};

export type TrendChartProps = {
  /** The period so far, one point per day, oldest first. The line stops after the last one. */
  points: readonly TrendPoint[];
  /** How many points the whole period has. More than `points.length` leaves room to the right. */
  slots?: number;
  /** Previous period's points, lined up by day number; drawn as the dashed ghost. */
  ghost?: readonly Pick<TrendPoint, "value">[];
  /** What the line is: "Hammer, running total". */
  name: string;
  /** What the ghost is: "Previous 30 days". */
  ghostName?: string | undefined;
  /**
   * Whether the tooltip shows the change against the ghost ("▲ 21%"). Default true. Leave it off
   * when the ghost is not the same measure a second time, such as cash out beside cash in.
   */
  ghostCompare?: boolean;
  /** The table view's caption, when it is not the series' name: the card's title. */
  tableTitle?: string | undefined;
  format: ValueFormat;
  /** One sentence for the plot's accessible name: "Hammer, running total: £2.10m after 12 days, up 21%". */
  summary: string;
  /** Plot height: 240 on desktop; 160 on a phone unless `compact` is false. */
  compact?: boolean;
  className?: string;
};

/** The change against the ghost on the same day, "▲ 21%", with its spoken form. */
function ghostChange(value: number, ghost: number | null | undefined): string | null {
  const change = metricChange({ changeUnit: "percent", riseIsGood: true }, value, ghost);
  if (!change) return null;
  const arrow = change.direction === "up" ? "▲" : change.direction === "down" ? "▼" : "–";
  return spoken(
    change.direction === "flat" ? "No change" : `${arrow} ${change.text}`,
    change.spoken,
  );
}

export const PLOT_HEIGHT = "h-60 max-sm:h-40";

/**
 * A running total as a line: ink for this period, a dashed ghost for the one before, lined up
 * by day number, with three gridlines (0, middle, top) and 12px axis labels in a 44px gutter.
 * Drawn on the server: the lines are SVG in a stretched box (the stroke stays 1.5px), the text,
 * grid and markers are HTML so nothing is distorted. The crosshair, tooltip, arrow keys and
 * table come from the chart island and the card around it.
 */
export function TrendChart({
  points,
  slots,
  ghost,
  name,
  ghostName,
  ghostCompare = true,
  tableTitle,
  format,
  summary,
  compact = false,
  className,
}: TrendChartProps) {
  const count = Math.max(slots ?? points.length, points.length, ghost?.length ?? 0, 2);
  const top = niceMax(
    Math.max(
      0,
      ...points.map((point) => point.value),
      ...(ghost ?? []).map((point) => point.value),
    ),
    { integer: format.integer === true },
  );
  const share = (value: number) => Math.min(1, Math.max(0, value / top));
  const line = points.map((point, index) => [lineShare(index, count), share(point.value)] as const);
  const ghostLine = (ghost ?? []).map(
    (point, index) => [lineShare(index, count), share(point.value)] as const,
  );
  const xs = line.map(([x]) => Number(x.toFixed(4)));
  const ys = line.map(([, y]) => Number(y.toFixed(4)));
  const tips = points.map((point) => {
    const change = ghostCompare ? ghostChange(point.value, point.ghostValue) : null;
    return [
      point.heading,
      [format.exact(point.value), change].filter(Boolean).join(" · "),
      ...(point.ghostValue !== null && point.ghostValue !== undefined
        ? [`${point.ghostLabel ?? ghostName ?? "Before"} ${format.exact(point.ghostValue)}`]
        : []),
      ...(point.note ? [point.note] : []),
    ];
  });
  const last = line[line.length - 1];
  const gridlines = [1, 0.5, 0] as const;
  const labelAt = (index: number) => points[index]?.tick ?? "";
  const ticks = axisTicks(count, 6);
  const latest = points[points.length - 1];

  return (
    <div className={cn("min-w-0", className)}>
      <div data-chart-view="chart" className="min-w-0">
        {/* The phone readout: a fixed two lines that follow a tap or a drag. */}
        <div
          data-chart-readout=""
          className="mb-2 hidden h-10 flex-col justify-center max-sm:flex"
          aria-hidden
        >
          <span className="truncate text-staff-xs text-staff-muted">{latest?.heading ?? ""}</span>
          <span className="truncate text-staff-md font-medium tabular-nums text-staff-fg">
            {latest ? format.exact(latest.value) : ""}
          </span>
        </div>
        <div className="grid grid-cols-[44px_minmax(0,1fr)] gap-x-2">
          <div aria-hidden className={cn("relative", compact ? "h-40" : PLOT_HEIGHT)}>
            {gridlines.map((position) => (
              <span
                key={position}
                className={cn(
                  "absolute right-0 left-0 text-right text-staff-xs tabular-nums text-staff-muted",
                  position === 1
                    ? "top-0 -translate-y-1/2"
                    : position === 0
                      ? "bottom-0 translate-y-1/2"
                      : "top-1/2 -translate-y-1/2",
                )}
              >
                {format.compact(position * top)}
              </span>
            ))}
          </div>
          <div
            data-chart-plot=""
            data-xs={JSON.stringify(xs)}
            data-ys={JSON.stringify(ys)}
            data-tips={JSON.stringify(tips)}
            // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls; this labels a drawing
            role="group"
            aria-label={summary}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: one tab stop per plot; arrow keys move the crosshair
            tabIndex={0}
            className={cn(
              "relative min-w-0 touch-pan-y rounded-staff-xs outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-staff-focus focus-visible:outline-solid",
              compact ? "h-40" : PLOT_HEIGHT,
            )}
          >
            {gridlines.map((position) => (
              <span
                key={position}
                aria-hidden
                className={cn(
                  "absolute right-0 left-0 border-t border-staff-line",
                  position === 1
                    ? "top-0"
                    : position === 0
                      ? "bottom-0 border-staff-line-strong"
                      : "top-1/2",
                )}
              />
            ))}
            {/* biome-ignore lint/a11y/noSvgWithoutTitle: the plot's group label and the table carry the data */}
            <svg
              aria-hidden
              focusable="false"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 size-full overflow-visible"
            >
              {ghostLine.length > 1 ? (
                <path
                  data-trend="ghost"
                  d={linePath(ghostLine)}
                  fill="none"
                  stroke="var(--color-staff-subtle)"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
              {line.length > 1 ? (
                <path
                  data-trend="line"
                  d={linePath(line)}
                  fill="none"
                  stroke="var(--color-staff-ink)"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
            </svg>
            {last ? (
              <span
                aria-hidden
                data-trend="end"
                className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-staff-ink"
                style={{ left: pct(last[0]), top: pct(1 - last[1]) }}
              />
            ) : null}
            <span
              aria-hidden
              data-chart-cross=""
              hidden
              className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-staff-line-strong"
            />
            <span
              aria-hidden
              data-chart-dot=""
              hidden
              className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-staff-surface bg-staff-ink"
            />
            <div
              data-chart-tip=""
              hidden
              aria-live="polite"
              className="pointer-events-none absolute top-0 z-10 w-max max-w-60 rounded-staff-md border border-staff-line bg-staff-raised px-3 py-2 text-staff-xs text-staff-fg tabular-nums shadow-staff-md [&>div:first-child]:font-medium [&>div:not(:first-child)]:text-staff-muted"
            />
          </div>
          <span aria-hidden />
          <div aria-hidden className="relative mt-2 h-4">
            {ticks.map(({ index, hideOn }) => {
              const x = lineShare(index, count);
              return (
                <span
                  key={index}
                  className={cn(
                    "absolute text-staff-xs whitespace-nowrap tabular-nums text-staff-muted",
                    x === 0 ? "left-0" : x === 1 ? "right-0" : "-translate-x-1/2",
                    hideOn,
                  )}
                  style={x === 0 || x === 1 ? undefined : { left: pct(x) }}
                >
                  {labelAt(index)}
                </span>
              );
            })}
          </div>
        </div>
      </div>
      <TrendTable
        points={points}
        name={name}
        tableTitle={tableTitle}
        ghostName={ghostName}
        format={format}
      />
    </div>
  );
}

/** The table view: one row per point. Shown in place of the chart by the card's toggle. */
function TrendTable({
  points,
  name,
  tableTitle,
  ghostName,
  format,
}: Pick<TrendChartProps, "points" | "name" | "tableTitle" | "ghostName" | "format">) {
  const hasGhost = points.some(
    (point) => point.ghostValue !== null && point.ghostValue !== undefined,
  );
  return (
    <section
      data-chart-view="table"
      hidden
      aria-label={`${tableTitle ?? name}, table`}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling table must be reachable by keyboard
      tabIndex={0}
      className="max-h-80 overflow-auto outline-none focus-visible:outline-2 focus-visible:outline-staff-focus focus-visible:outline-solid"
    >
      <table className="w-full border-collapse text-left text-staff-sm tabular-nums">
        <caption className="sr-only">{tableTitle ?? name}</caption>
        <thead>
          <tr className="border-b border-staff-line text-staff-xs text-staff-muted">
            <th scope="col" className="py-2 pr-3 font-medium">
              Day
            </th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">
              {name}
            </th>
            {hasGhost ? (
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                {ghostName ?? "Previous period"}
              </th>
            ) : null}
            {hasGhost ? (
              <th scope="col" className="py-2 text-right font-medium">
                Change
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {points.map((point) => {
            const change = metricChange(
              { changeUnit: "percent", riseIsGood: true },
              point.value,
              point.ghostValue,
            );
            return (
              <tr key={point.heading} className="border-b border-staff-line-subtle">
                <th scope="row" className="py-2 pr-3 font-normal text-staff-fg">
                  {point.heading}
                </th>
                <td className="py-2 pr-3 text-right text-staff-fg">{format.exact(point.value)}</td>
                {hasGhost ? (
                  <td className="py-2 pr-3 text-right text-staff-muted">
                    {point.ghostValue !== null && point.ghostValue !== undefined
                      ? `${point.ghostLabel ? `${point.ghostLabel} ` : ""}${format.exact(point.ghostValue)}`
                      : "—"}
                  </td>
                ) : null}
                {hasGhost ? (
                  <td className="py-2 text-right text-staff-muted">
                    {change ? change.spoken : "—"}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
