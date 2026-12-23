import { cn } from "@auction/ui";
import type { ReactNode } from "react";

export type MarketingToolbarRowProps = {
  /** Result count or context line (e.g. "24 lots"). */
  countLabel?: string;
  /** Hide the count from `lg` up, where the toolbar carries facet dropdowns instead. */
  countMobileOnly?: boolean;
  /** Desktop-only inline filters (`hidden` below `lg` when `mobileFilterTrigger` is set). */
  filters?: ReactNode;
  sort?: ReactNode;
  /** View switcher, copy link, etc. */
  trailing?: ReactNode;
  /** Mobile/tablet filter sheet trigger (`lg:hidden`). */
  mobileFilterTrigger?: ReactNode;
  /** When true, trailing controls move to a second row below `lg`. */
  stackTrailingOnMobile?: boolean;
  /** Home sections: only stack when both `filters` and `trailing` are set. */
  stackTrailingRequiresFilters?: boolean;
  /** Full-width row below the primary toolbar (e.g. archive status chips). */
  secondaryRow?: ReactNode;
  /** Full-width removable active filter chips. */
  activeFiltersRow?: ReactNode;
};

/** Shared count + filter + sort + trailing row for marketing toolbars. */
export function MarketingToolbarRow({
  countLabel,
  countMobileOnly = false,
  filters,
  sort,
  trailing,
  mobileFilterTrigger,
  stackTrailingOnMobile = false,
  stackTrailingRequiresFilters = false,
  secondaryRow,
  activeFiltersRow,
}: MarketingToolbarRowProps) {
  const hideFiltersOnMobile = Boolean(mobileFilterTrigger);
  const stackTrailing =
    stackTrailingOnMobile &&
    Boolean(trailing) &&
    (stackTrailingRequiresFilters ? Boolean(filters) : Boolean(mobileFilterTrigger || !filters));

  // A count is never truncated ("8 availab…"): it keeps its width and the controls beside it wrap.
  const countClassName = hideFiltersOnMobile
    ? "shrink-0 whitespace-nowrap font-label text-xs font-medium text-on-surface-variant tabular-nums"
    : countLabel
      ? "shrink-0 whitespace-nowrap font-label text-xs font-medium text-on-surface-variant tabular-nums"
      : "";

  return (
    <div className="flex flex-col gap-2 md:gap-0">
      <div className="flex min-w-0 min-h-11 items-center gap-2 md:gap-3">
        {countLabel ? (
          <p className={cn(countClassName, countMobileOnly && "lg:hidden")}>{countLabel}</p>
        ) : null}
        {filters ? (
          <div
            className={cn(
              "min-w-0 flex-1 md:items-center",
              hideFiltersOnMobile ? "hidden lg:flex" : "flex",
            )}
          >
            {filters}
          </div>
        ) : null}
        {/* Below lg the controls wrap rather than run off a phone screen: the group shrinks to the
            row and the last control (usually the view switch) moves under the others, right-aligned. */}
        <div
          data-testid="toolbar-controls"
          className={cn(
            "flex min-w-0 flex-wrap items-center justify-end gap-2 md:gap-3 lg:shrink-0 lg:flex-nowrap",
            countLabel || filters ? "ml-auto" : "",
          )}
        >
          {mobileFilterTrigger ? (
            <div className="shrink-0 lg:hidden">{mobileFilterTrigger}</div>
          ) : null}
          {sort ? <div className="shrink-0">{sort}</div> : null}
          {trailing ? (
            <div
              className={cn(
                "flex shrink-0 items-center gap-2 md:gap-3",
                stackTrailing && "hidden lg:flex",
              )}
            >
              {trailing}
            </div>
          ) : null}
        </div>
      </div>
      {stackTrailing ? (
        <div
          data-testid="mobile-trailing-row"
          className="flex items-center justify-end gap-2 pt-1 lg:hidden"
        >
          {trailing}
        </div>
      ) : null}
      {secondaryRow ? (
        <div className="hidden border-t border-border-hairline/60 pt-1.5 lg:block">
          {secondaryRow}
        </div>
      ) : null}
      {activeFiltersRow ? <div className="pt-1.5">{activeFiltersRow}</div> : null}
    </div>
  );
}
