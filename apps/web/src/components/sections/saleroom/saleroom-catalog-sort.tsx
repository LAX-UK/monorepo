"use client";

import { UrlSortMenu } from "@/components/marketing/url-sort-menu";
import { SALEROOM_CATALOG_SORT_OPTIONS } from "@/lib/marketing/saleroom-catalog-sort";

/**
 * The catalogue's sort control: the kit sort menu, keeping the choice in the address. `autoFocus`
 * moves focus to it when it replaces a stand-in that had focus, and `autoOpen` opens its list when
 * it replaces a stand-in that was pressed.
 */
export function SaleroomCatalogSort({
  autoFocus = false,
  autoOpen = false,
}: {
  autoFocus?: boolean;
  autoOpen?: boolean;
}) {
  return (
    <UrlSortMenu
      param="sort"
      defaultValue="lot"
      options={SALEROOM_CATALOG_SORT_OPTIONS}
      clearParams={["page"]}
      autoFocus={autoFocus}
      autoOpen={autoOpen}
    />
  );
}
