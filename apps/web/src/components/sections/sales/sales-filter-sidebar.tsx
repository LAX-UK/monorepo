"use client";

import { MarketingFilterSidebar } from "@/components/marketing/marketing-filter-sidebar";
import {
  SalesFilterGroupContents,
  salesFilterGroupBodyClass,
} from "@/components/sections/sales/sales-filter-group-contents";
import {
  MARKETING_FILTER_RAIL_STICKY,
  MARKETING_FILTER_RESULT_COUNT,
} from "@/lib/marketing/filter-rail";
import type { SalesFacetCounts } from "@/lib/marketing/sales-calendar-facets";
import type { CalendarSalesUrlState } from "@/lib/marketing/sales-calendar-params";
import {
  SALES_FILTER_SIDEBAR_DEFAULT_OPEN,
  SALES_FILTER_SIDEBAR_GROUPS,
} from "@/lib/marketing/sales-filter-sidebar-catalog";
import { DisclosureGroup, DisclosureItem } from "@auction/ui/lax/disclosure";
import { cn } from "@auction/ui/lib/utils";

type Category = { id: string; name: string };

type Props = {
  state: CalendarSalesUrlState;
  resultCount: number;
  categories: Category[];
  years: number[];
  facets: SalesFacetCounts | null;
  className?: string;
  showResultCount?: boolean;
  onLinkClick?: () => void;
};

export function SalesFilterSidebar({
  state,
  resultCount,
  categories,
  years,
  facets,
  className,
  showResultCount = true,
  onLinkClick,
}: Props) {
  return (
    <MarketingFilterSidebar
      className={cn(
        "space-y-4 pb-0 lg:border-outline-variant dark:lg:border-outline-variant/30",
        MARKETING_FILTER_RAIL_STICKY,
        className,
      )}
    >
      {showResultCount ? (
        <div className="border-b border-outline-variant pb-3 dark:border-outline-variant/30">
          <p className={MARKETING_FILTER_RESULT_COUNT} aria-live="polite" aria-atomic="true">
            Showing {resultCount} result{resultCount === 1 ? "" : "s"}
          </p>
        </div>
      ) : null}

      {/*
        Every group's options stay in the HTML (server and client) so each value is a crawlable
        link even while its group is collapsed: a closed native `details` keeps its body in the
        page and out of view, out of the tab order and out of the accessibility tree.
      */}
      <DisclosureGroup
        type="multiple"
        defaultValue={SALES_FILTER_SIDEBAR_DEFAULT_OPEN}
        className="w-full"
      >
        {SALES_FILTER_SIDEBAR_GROUPS.map((g) => (
          <DisclosureItem key={g.value} value={g.value} title={g.title} className="last:border-b">
            <div className={salesFilterGroupBodyClass[g.value]}>
              <SalesFilterGroupContents
                group={g.value}
                state={state}
                categories={categories}
                years={years}
                facets={facets}
                {...(onLinkClick ? { onLinkClick } : {})}
              />
            </div>
          </DisclosureItem>
        ))}
      </DisclosureGroup>
    </MarketingFilterSidebar>
  );
}
