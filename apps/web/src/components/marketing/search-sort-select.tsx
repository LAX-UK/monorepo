"use client";

import { useSearchCatalogPending } from "@/components/marketing/search-catalog-client";
import { UrlSortMenu } from "@/components/marketing/url-sort-menu";

export const SORT_OPTIONS = [
  { value: "endingAsc", label: "Ending soon" },
  { value: "createdDesc", label: "Newest" },
  { value: "hammerDesc", label: "Price · High to low" },
] as const;

export type SearchSortValue = (typeof SORT_OPTIONS)[number]["value"];

export function SearchSortSelect({ value: _value }: { value: SearchSortValue }) {
  return (
    <UrlSortMenu
      param="sort"
      defaultValue="endingAsc"
      options={SORT_OPTIONS}
      resetParams={{ offset: "0" }}
      usePendingNavigation={useSearchCatalogPending}
    />
  );
}

export function sortLabel(value: SearchSortValue): string {
  return SORT_OPTIONS.find((o) => o.value === value)?.label ?? value;
}
