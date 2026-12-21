import { cn } from "../lib/cn.js";
import { axisTicks, columnShare } from "./chart-geometry.js";
import type { ValueFormat } from "./trend-chart.js";

export type ColumnTone = "past" | "current" | "booked";

export type ColumnDatum = {
  /** The x label: "28 Nov". */
  tick: string;
  /** The tooltip's heading and the table's first cell: "Sat 28 Nov · Watches". */
  heading: string;
  value: number;
  tone?: ColumnTone;
  /** One more fact for the tooltip: "Booked", "42 lots". */
  note?: string;
};

const TONE_CLASS: Record<ColumnTone, string> = {
  past: "bg-staff-subtle [[data-on]>&]:bg-staff-muted",
  current: "bg-staff-ink",
  // Booked is something promised, not yet happened: an outline, not a fill.
  booked: "border border-b-0 border-staff-line-strong bg-transparent",
};

type ColumnsProps = {
  columns: readonly ColumnDatum[];
  format: ValueFormat;
  /** The series' name: "Hammer", "Dispatched". */
  name: string;
  /** The table view's caption, when it is not the series' name: the card's title. */
  tableTitle?: string | undefined;
  summary: string;
  /** Which column carries its value as a label; the rest are read by hover, focus and the table. */
  labelled: number;
  className?: string;
};

/**
 * Columns on one baseline: at most 24px wide, a 4px top radius, the one value label on one
 * column. The kit's two column charts (`SaleColumns`, `ColumnChart`) differ only in which
 * column is ink and which is labelled.
 */
function Columns({
  columns,
  format,
  name,
  tableTitle,
  summary,
  labelled,
  className,
}: ColumnsProps) {
  const top = Math.max(0, ...columns.map((column) => column.value));
  const count = columns.length;
  const xs = columns.map((_, index) => Number(columnShare(index, count).toFixed(4)));
  const tips = columns.map((column) => [
    column.heading,
    format.exact(column.value),
    ...(column.note ? [column.note] : []),
  ]);
  const ticks = axisTicks(count, count > 12 ? 6 : 8);
  const latest = columns[count - 1];
  return (
    <div className={cn("min-w-0", className)}>
      <div data-chart-view="chart" className="min-w-0">
        <div
          data-chart-readout=""
          aria-hidden
          className="mb-2 hidden h-10 flex-col justify-center max-sm:flex"
        >
          <span className="truncate text-staff-xs text-staff-muted">{latest?.heading ?? ""}</span>
          <span className="truncate text-staff-md font-medium tabular-nums text-staff-fg">
            {latest ? format.exact(latest.value) : ""}
          </span>
        </div>
        <div
          data-chart-plot=""
          data-xs={JSON.stringify(xs)}
          data-tips={JSON.stringify(tips)}
          // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls; this labels a drawing
          role="group"
          aria-label={summary}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: one tab stop per plot; arrow keys move between columns
          tabIndex={0}
          className="relative h-60 min-w-0 touch-pan-y rounded-staff-xs outline-none max-sm:h-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-staff-focus focus-visible:outline-solid"
        >
          <div
            aria-hidden
            className="absolute inset-x-0 bottom-0 border-t border-staff-line-strong"
          />
          <div className="absolute inset-0 flex items-end">
            {columns.map((column, index) => {
              const tone = column.tone ?? "past";
              const ratio = top > 0 ? column.value / top : 0;
              const height = `calc((100% - 24px) * ${Number(ratio.toFixed(4))})`;
              const edge =
                index === 0
                  ? "left-0"
                  : index === count - 1
                    ? "right-0"
                    : "left-1/2 -translate-x-1/2";
              return (
                <div
                  key={`${column.heading}-${index}`}
                  data-i={index}
                  className="relative flex h-full min-w-0 flex-1 items-end justify-center"
                >
                  <span
                    aria-hidden
                    data-col={index}
                    className={cn("block w-full max-w-6 rounded-t-staff-xs", TONE_CLASS[tone])}
                    style={{ height, minHeight: column.value > 0 ? 2 : 0 }}
                  />
                  {index === labelled ? (
                    <span
                      aria-hidden
                      className={cn(
                        "absolute text-staff-xs font-medium tabular-nums whitespace-nowrap text-staff-fg",
                        edge,
                      )}
                      style={{ bottom: `calc((100% - 24px) * ${Number(ratio.toFixed(4))} + 4px)` }}
                    >
                      {format.compact(column.value)}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div
            data-chart-tip=""
            hidden
            aria-live="polite"
            className="pointer-events-none absolute top-0 z-10 w-max max-w-60 rounded-staff-md border border-staff-line bg-staff-raised px-3 py-2 text-staff-xs text-staff-fg tabular-nums shadow-staff-md [&>div:first-child]:font-medium [&>div:not(:first-child)]:text-staff-muted"
          />
        </div>
        <div aria-hidden className="relative mt-2 h-4">
          {ticks.map(({ index, hideOn }) => {
            const x = columnShare(index, count);
            const edge =
              index === 0 ? "left-0" : index === count - 1 ? "right-0" : "-translate-x-1/2";
            return (
              <span
                key={index}
                className={cn(
                  "absolute text-staff-xs whitespace-nowrap tabular-nums text-staff-muted",
                  edge,
                  hideOn,
                )}
                style={
                  index === 0 || index === count - 1
                    ? undefined
                    : { left: `${Number((x * 100).toFixed(2))}%` }
                }
              >
                {columns[index]?.tick}
              </span>
            );
          })}
        </div>
      </div>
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
                When
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                {name}
              </th>
              <th scope="col" className="py-2 font-medium">
                Note
              </th>
            </tr>
          </thead>
          <tbody>
            {columns.map((column, index) => (
              <tr key={`${column.heading}-${index}`} className="border-b border-staff-line-subtle">
                <th scope="row" className="py-2 pr-3 font-normal text-staff-fg">
                  {column.heading}
                </th>
                <td className="py-2 pr-3 text-right text-staff-fg">{format.exact(column.value)}</td>
                <td className="py-2 text-staff-muted">{column.note ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export type SaleColumnsProps = Omit<ColumnsProps, "labelled" | "columns"> & {
  /** The last closed sales, oldest first; the chart shows the last eight. */
  sales: readonly Omit<ColumnDatum, "tone">[];
};

/** The last eight closed sales: the latest in ink with its value, the others quiet. */
export function SaleColumns({ sales, ...rest }: SaleColumnsProps) {
  const shown = sales.slice(-8);
  return (
    <Columns
      {...rest}
      columns={shown.map((sale, index) => ({
        ...sale,
        tone: index === shown.length - 1 ? "current" : "past",
      }))}
      labelled={shown.length - 1}
    />
  );
}

export type ColumnChartProps = Omit<ColumnsProps, "labelled">;

/**
 * Columns by day or by stage: past in the quiet grey, today in ink, what is booked but not yet
 * happened as an outline. Only the busiest column is labelled.
 */
export function ColumnChart(props: ColumnChartProps) {
  let busiest = 0;
  props.columns.forEach((column, index) => {
    if (column.value > (props.columns[busiest]?.value ?? 0)) busiest = index;
  });
  return <Columns {...props} labelled={busiest} />;
}
