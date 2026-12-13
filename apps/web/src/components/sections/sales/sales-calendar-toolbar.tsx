"use client";

import { MarketingListToolbar } from "@/components/marketing/marketing-list-toolbar";
import { SalesCalendarActiveFilters } from "@/components/sections/sales/sales-calendar-active-filters";
import { SalesCalendarFilterSheet } from "@/components/sections/sales/sales-calendar-filter-sheet";
import { SalesFilterChips } from "@/components/sections/sales/sales-filter-chips";
import {
  type SalesBrowseView,
  SalesViewSwitcher,
} from "@/components/sections/sales/sales-view-switcher";
import type { SalesFacetCounts } from "@/lib/marketing/sales-calendar-facets";
import {
  type CalendarSalesUrlState,
  countActiveCalendarFilters,
} from "@/lib/marketing/sales-calendar-params";
import { showResultsLabel } from "@auction/marketing-ui/filter-sheet-results-label";

type Category = { id: string; name: string };

export type SalesCalendarToolbarProps = {
  state: CalendarSalesUrlState;
  resultCount: number;
  categories: Category[];
  years: number[];
  facets: SalesFacetCounts | null;
  calendarView: SalesBrowseView;
};

/** Sticky sales calendar toolbar: filtered count + filter sheet + optional desktop quick chips + view. */
export function SalesCalendarToolbar({
  state,
  resultCount,
  categories,
  years,
  facets,
  calendarView,
}: SalesCalendarToolbarProps) {
  // The tab carries the count; it is repeated here only while a filter narrows the list.
  const countLabel =
    countActiveCalendarFilters(state) > 0
      ? `${resultCount} sale${resultCount === 1 ? "" : "s"}`
      : undefined;
  const resultCountLabel = showResultsLabel(resultCount);

  return (
    <>
      <MarketingListToolbar
        {...(countLabel ? { countLabel } : {})}
        mobileFilterTrigger={
          <SalesCalendarFilterSheet
            state={state}
            resultCount={resultCount}
            categories={categories}
            years={years}
            facets={facets}
            resultCountLabel={resultCountLabel}
          />
        }
        filters={<SalesFilterChips state={state} categories={categories} />}
        trailing={<SalesViewSwitcher value={calendarView} />}
      />
      <SalesCalendarActiveFilters state={state} categories={categories} />
    </>
  );
}
