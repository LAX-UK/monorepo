import { buttonVariants } from "@auction/ui/lax/button-variants";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { SparklineSkeleton } from "@auction/ui/lax/sparkline";
import type { TableDensity } from "../data/types.js";
import { cn } from "../lib/cn.js";
import { PageHeader } from "../shell/page-header.js";

/**
 * A column of the loading table: its header, or the header with the parts of the real column
 * that set its width and alignment, so the header row and the rows under it line up as loaded.
 */
export type ListLoadingColumn =
  | string
  | {
      header: string;
      /** CSS width, as `DataColumn` takes it. */
      width?: string;
      /** Right-aligned, as the real numeric column is. */
      numeric?: boolean;
      /** Hidden below this breakpoint, as the real column is. */
      hideBelow?: "md" | "lg" | "xl";
      /** Keeps the header for screen readers only, as the row actions column does. */
      headerHidden?: boolean;
    };

const hideBelowClass = {
  md: "hidden md:table-cell",
  lg: "hidden lg:table-cell",
  xl: "hidden xl:table-cell",
};

const metricColumns: Record<number, string> = {
  1: "md:grid-cols-1",
  2: "md:grid-cols-2",
  3: "md:grid-cols-3",
  4: "md:grid-cols-4",
};

/**
 * `MetricStrip` while it loads (its frame, and the final-size cell of `MetricCellSkeleton` for each
 * metric), drawn here because both import client modules. `list-page-skeleton.test.tsx` renders
 * the real strip beside it and requires the same markup.
 */
function MetricsLoading({ label, count }: { label: string; count: number }) {
  return (
    <section aria-label={label} className="flex flex-col gap-2">
      <div className="flex min-h-5 items-center justify-between gap-3 px-0.5">
        <p className="text-staff-xs text-staff-muted">
          <Skeleton className="h-3 w-24" />
        </p>
      </div>
      <div
        className={cn(
          "grid overflow-hidden rounded-staff-lg border border-staff-line bg-staff-surface",
          count === 1 ? "grid-cols-1" : "grid-cols-2",
          metricColumns[count],
        )}
      >
        {Array.from({ length: count }, (_, index) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholder cells have no identity
            key={index}
            className={cn(
              index % 2 === 1 && "border-l border-staff-line-subtle",
              index >= 2 && "border-t border-staff-line-subtle md:border-t-0",
              index >= 1 && "md:border-l",
              count > 1 && count % 2 === 1 && index === count - 1 && "col-span-2 md:col-span-1",
            )}
          >
            <div data-metric-cell="" className="@container min-w-0">
              <div className="grid grid-cols-1 gap-x-3 px-4 py-3 @min-[15rem]:grid-cols-[minmax(0,1fr)_auto]">
                <div className="flex flex-col">
                  <Skeleton className="my-0.5 h-3 w-20" />
                  <Skeleton className="mt-1.5 h-5 w-28 mb-1" />
                </div>
                <div className="hidden flex-col items-end gap-0.5 @min-[15rem]:flex">
                  <Skeleton className="h-5 w-12 rounded-lax-badge" />
                  <SparklineSkeleton width={80} height={24} />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * The primary action beside the title while it loads: a bar the size of the real button, which is
 * drawn by the same `buttonVariants` with its label and icon slot left invisible, so the width
 * follows the label and the header does not change when the page arrives.
 */
function ActionPlaceholder({ label }: { label: string }) {
  return (
    <span
      aria-hidden
      className={cn(buttonVariants({ variant: "ghost", size: "md" }), "pointer-events-none")}
    >
      <Skeleton className="absolute inset-0 rounded-lax-control" />
      <span className="invisible size-4 shrink-0" />
      <span className="invisible">{label}</span>
    </span>
  );
}

/** A control the real toolbar shows after the search, drawn at its final width. */
export type ListLoadingControl = "filter" | "display";

/** The phone list's row: how many lines it stacks and whether a round avatar leads them. */
export type ListLoadingPhoneRow = { lines?: 2 | 3; avatar?: boolean };

/**
 * A row of the phone list. With the defaults it is `DataTable`'s own loading row (two bars); a list
 * that stacks a third line or leads with an avatar says so, and the row takes the real one's shape.
 */
function PhoneRow({ lines = 2, avatar = false }: ListLoadingPhoneRow) {
  if (lines === 2 && !avatar) {
    return (
      <li aria-hidden className="flex flex-col gap-2 px-4 py-3">
        <Skeleton className="h-3.5 w-2/3" />
        <Skeleton className="h-3 w-1/2" />
      </li>
    );
  }
  return (
    <li aria-hidden className="flex min-h-11 items-start gap-3 px-4 py-3">
      {avatar ? <Skeleton className="size-8 shrink-0 rounded-full" /> : null}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-3.5 w-2/3" />
        {Array.from({ length: lines - 1 }, (_, line) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholder lines have no identity
          <Skeleton key={line} className="h-3 w-1/2" />
        ))}
      </div>
    </li>
  );
}

/** The table's sticky header cell, as `DataTable` draws it at rest. */
const STICKY_HEAD_CELL =
  "sticky top-[calc(var(--staff-sticky-top,0px)+var(--staff-table-toolbar-height,0px))] z-10 bg-staff-surface shadow-[inset_0_-1px_0_var(--color-staff-line)]";

/**
 * A list page while it loads, in the ListPage layout: the real title and description, the metric strip when the
 * page has one, then a table card of the final height, so nothing moves when the rows arrive.
 * For route `loading` files, which cannot pass the page's column functions.
 *
 * A server component with no client module in its imports, so a page that draws it as a `Suspense`
 * fallback adds no JavaScript to its route (it is the `@auction/staff-ui/server` entry's
 * `ListLoadingSkeleton`; the kit's `ListPageSkeleton` in `data/list-page-skeleton.tsx` is a client
 * module and stays for the pages that already ship it, because moving it would change the client
 * set every Bid route shares). The name differs on purpose: the two are never confused, and
 * `list-page-skeleton.test.tsx` renders `DataTable`, `MetricStrip` and the kit's skeleton beside
 * this one and fails when they differ, so they cannot drift. The busy state is announced once:
 * `aria-busy` on the page and one polite "Loading" output, as the record screens do.
 */
export function ListLoadingSkeleton({
  title,
  description,
  columns,
  action,
  footnote = false,
  metrics = 0,
  views = true,
  toolbar = true,
  density = "comfortable",
  selectable = false,
  controls = ["filter", "display"],
  phoneRow = {},
}: {
  title: string;
  description?: string;
  /**
   * Column headers, so the header row is already right. A column that sets a width, aligns right
   * or hides on a narrow screen says so with the object form.
   */
  columns: readonly ListLoadingColumn[];
  /**
   * The label of the page's primary action beside its title, drawn as a placeholder the width of
   * that button. Leave it out when the page has none.
   */
  action?: string;
  /**
   * A line of explanation under the table. `true` draws a bar; the page's own sentence, passed as
   * a string, is drawn as text so it wraps as the real one does.
   */
  footnote?: boolean | string;
  /** How many metrics the page's summary shows; 0 for none. */
  metrics?: number;
  /** Whether the list has view tabs. */
  views?: boolean;
  /**
   * Whether the table has a search and filter toolbar. Off for a plain table such as a short
   * catalogue, which has none; `views` then has nothing to sit in and is ignored.
   */
  toolbar?: boolean;
  /** The table's row density, as `DataTable` takes it, so the rows are already the final height. */
  density?: TableDensity;
  /** Whether the real table has a checkbox column, so the first column starts where it does. */
  selectable?: boolean;
  /**
   * The controls after the search, in order: "Filter" and "Display" by default. A list that has no
   * filters passes `["display"]`, none passes `[]`, so the toolbar shows only what the real one does.
   */
  controls?: readonly ListLoadingControl[];
  /**
   * The rows of the phone list: two lines by default (the name and one fact), three when the list
   * stacks more under it, and an avatar when the first column leads with one, so the rows are
   * already the height they will be.
   */
  phoneRow?: ListLoadingPhoneRow;
}) {
  const specs: Array<Exclude<ListLoadingColumn, string>> = columns.map((column) =>
    typeof column === "string" ? { header: column } : column,
  );
  const label = `${title}, loading`;
  const rowHeight = density === "compact" ? "h-9" : "h-11";
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <output className="sr-only">Loading</output>
      <PageHeader
        title={title}
        {...(description ? { description } : {})}
        {...(action ? { primaryAction: <ActionPlaceholder label={action} /> } : {})}
      />
      {metrics > 0 ? (
        <MetricsLoading label={`${title} summary, loading`} count={Math.min(metrics, 4)} />
      ) : null}
      <div className="relative">
        <div className="overflow-clip bg-staff-surface rounded-staff-lg border border-staff-line">
          {toolbar ? (
            <div
              data-staff-sticky-toolbar=""
              className="border-b border-staff-line bg-staff-surface md:sticky md:top-[var(--staff-sticky-top,0px)] md:z-20"
            >
              <div className="flex flex-col">
                {views ? (
                  <div className="flex h-[41px] items-center gap-4 border-b border-staff-line-subtle px-4">
                    <Skeleton className="h-3 w-12" />
                    <Skeleton className="h-3 w-16" />
                    <Skeleton className="h-3 w-14" />
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 md:flex-nowrap">
                  <Skeleton className="h-control-sm w-full rounded-staff-sm md:w-auto md:min-w-0 md:flex-1" />
                  {controls.includes("filter") ? (
                    <Skeleton className="h-control-sm w-20 rounded-staff-sm" />
                  ) : null}
                  {controls.includes("display") ? (
                    <Skeleton className="hidden h-control-sm w-24 rounded-staff-sm md:block" />
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
          <div data-staff-sticky-header="" className="hidden md:block overflow-x-clip">
            <table
              aria-label={label}
              aria-rowcount={1}
              className="w-full table-fixed border-collapse text-staff-sm"
            >
              <thead>
                <tr className="h-9">
                  {selectable ? (
                    <th
                      scope="col"
                      style={{ width: "44px" }}
                      data-staff-select-cell=""
                      className={cn("pl-4 text-left [&>span]:flex", STICKY_HEAD_CELL)}
                    >
                      <span className="sr-only">Select all rows on this page</span>
                      <Skeleton className="size-4" />
                    </th>
                  ) : null}
                  {specs.map((column, index) => (
                    <th
                      key={`${index}-${column.header}`}
                      scope="col"
                      {...(column.width ? { style: { width: column.width } } : {})}
                      className={cn(
                        "px-3 text-staff-xs font-medium whitespace-nowrap text-staff-muted",
                        column.numeric ? "text-right" : "text-left",
                        index === 0 && !selectable && "pl-4",
                        index === specs.length - 1 && "pr-4",
                        column.hideBelow && hideBelowClass[column.hideBelow],
                        STICKY_HEAD_CELL,
                      )}
                    >
                      {column.headerHidden ? (
                        <span className="sr-only">{column.header}</span>
                      ) : (
                        column.header
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="">
                {Array.from({ length: 8 }, (_, rowIndex) => (
                  <tr
                    // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
                    key={rowIndex}
                    aria-hidden
                    className={cn(rowHeight, "border-b border-staff-line-subtle last:border-b-0")}
                  >
                    {selectable ? (
                      <td className="pl-4">
                        <Skeleton className="size-4" />
                      </td>
                    ) : null}
                    {specs.map((column, index) => (
                      <td
                        key={`${index}-${column.header}`}
                        className={cn(
                          "px-3",
                          index === 0 && !selectable && "pl-4",
                          column.hideBelow && hideBelowClass[column.hideBelow],
                        )}
                      >
                        <Skeleton
                          className={cn(
                            "h-3",
                            column.numeric ? "ml-auto w-14" : index === 0 ? "w-3/4" : "w-1/2",
                          )}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul aria-label={label} className="divide-y divide-staff-line-subtle md:hidden">
            {Array.from({ length: 6 }, (_, index) => (
              <PhoneRow
                // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
                key={index}
                {...phoneRow}
              />
            ))}
          </ul>
        </div>
      </div>
      {footnote ? (
        typeof footnote === "string" ? (
          <p className="flex items-center gap-2 text-staff-xs text-staff-muted">
            <Skeleton className="size-3.5 shrink-0" />
            {footnote}
          </p>
        ) : (
          <Skeleton className="h-3 w-3/4" />
        )
      ) : null}
    </div>
  );
}

/**
 * A page while it loads, when nothing is known about it: no title and no column names, only
 * quiet blocks where a heading and a table will be. For the loading file that stands in for any
 * page that has none of its own, so it can never show another page's name, or a fake one.
 */
export function NeutralLoadingSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <output className="sr-only">Loading</output>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="flex flex-col gap-3 rounded-staff-lg border border-staff-line bg-staff-surface p-4">
        {[0, 1, 2, 3, 4].map((row) => (
          <Skeleton key={row} className="h-9 w-full" />
        ))}
      </div>
    </div>
  );
}
