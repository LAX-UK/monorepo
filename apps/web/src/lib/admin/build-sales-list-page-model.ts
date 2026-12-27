import { countActiveCatalogFilters } from "@/lib/admin/catalog-list-filter-utils";
import { adminSaleListPath } from "@/lib/admin/catalog-routes";
import { saleActiveLensId, saleLensItems } from "@/lib/admin/catalog/sales-lenses";
import type { CatalogSegmentItem } from "@/lib/admin/catalog/types";
import { SALE_LENS_DEFAULT_SORT, isSaleListSortKey } from "@/lib/admin/sales-list-sort";
import { salesListController } from "./admin-list-controllers";
import { buildListHref } from "./admin-list-params";
import { salesListExportFilters } from "./sales-list-export-filters";

export type SalesListSearchParams = {
  status?: string;
  lifecycle?: string;
  settlement?: string;
  needsSetup?: string;
  lens?: string;
  delivery?: string;
  department?: string;
  q?: string;
  error?: string;
  limit?: string;
  offset?: string;
  period?: string;
  sort?: string;
  atg_attention?: string;
};

export function buildSalesListPageModel(sp: SalesListSearchParams) {
  const sort = isSaleListSortKey(sp.sort) ? sp.sort : undefined;
  const activeLensId = saleActiveLensId(sp);
  // What the table is sorted by: the URL's choice, or the order the tab opens in.
  const effectiveSort = sort ?? SALE_LENS_DEFAULT_SORT[activeLensId];

  const query = salesListController.parseQuery({ ...sp, sort: effectiveSort });

  const q = query.q;
  const deliveryFilter = query.delivery ?? null;
  const departmentFilter = query.departments ?? [];
  const settlementFilter = query.settlement ?? null;
  const setupFilter = Boolean(query.needsSetup);
  // A tab is a view of the list, not a filter: only what narrows a tab counts here.
  const hasListFilters = Boolean(
    q ||
      deliveryFilter ||
      departmentFilter.length > 0 ||
      settlementFilter ||
      setupFilter ||
      query.atgAttention,
  );
  const activeFilterCount = countActiveCatalogFilters([
    q?.trim() ? q : null,
    sort ?? null,
    deliveryFilter,
    departmentFilter.length > 0 ? departmentFilter.join(",") : null,
    settlementFilter,
    setupFilter ? "setup" : null,
  ]);

  const lenses: CatalogSegmentItem[] = [...saleLensItems(sp)];

  const exportFilters = salesListExportFilters(query, effectiveSort);

  return {
    query,
    sort,
    effectiveSort,
    q,
    deliveryFilter,
    departmentFilter,
    settlementFilter,
    setupFilter,
    activeLensId,
    hasListFilters,
    activeFilterCount,
    lenses,
    exportFilters,
    buildPaginationHref: (patch: Record<string, string | number | undefined>) =>
      buildListHref(adminSaleListPath(), sp, patch),
  };
}
