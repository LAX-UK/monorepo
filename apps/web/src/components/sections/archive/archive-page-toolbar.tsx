"use client";

import { MarketingListToolbar } from "@/components/marketing/marketing-list-toolbar";
import { ArchiveActiveFilters } from "@/components/sections/archive/archive-active-filters";
import { ArchiveFilterChips } from "@/components/sections/archive/archive-filter-chips";
import { ArchiveFilterSheet } from "@/components/sections/archive/archive-filter-sheet";
import type { ArchivePageQuery } from "@/lib/archive/build-archive-params";
import { showResultsLabel } from "@auction/marketing-ui/filter-sheet-results-label";

type Category = { id: string; name: string };

export type ArchivePageToolbarProps = {
  query: Pick<ArchivePageQuery, "endYear" | "categoryId" | "sortMode">;
  resultCount: number;
  categories: Category[];
  years: readonly number[];
};

/** Sticky archive toolbar: count + filter sheet + desktop quick chips + view. */
export function ArchivePageToolbar({
  query,
  resultCount,
  categories,
  years,
}: ArchivePageToolbarProps) {
  const countLabel = `${resultCount} lot${resultCount === 1 ? "" : "s"}`;
  const resultCountLabel = showResultsLabel(resultCount);

  return (
    <>
      <MarketingListToolbar
        countLabel={countLabel}
        mobileFilterTrigger={
          <ArchiveFilterSheet
            query={query}
            categories={categories}
            resultCountLabel={resultCountLabel}
            years={years}
          />
        }
        secondaryRow={<ArchiveFilterChips categories={categories} years={years} />}
      />
      <ArchiveActiveFilters query={query} categories={categories} className="mb-4 md:mb-6" />
    </>
  );
}
