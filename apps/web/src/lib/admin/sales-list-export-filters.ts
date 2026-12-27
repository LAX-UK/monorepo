import type { StaffSaleBucket } from "@auction/domain";
import type { SaleDeliveryMode } from "@auction/types";
import { SALE_LENS_BUCKET } from "./catalog/sales-lenses";
import type { SalesListQuery } from "./list-controllers/sales-list-query";
import type { SaleListSortKey } from "./sales-list-sort";

export type SalesListExportFilters = {
  /** The state staff see, as the list's tab names it. */
  staffState?: StaffSaleBucket;
  needsSetup?: "1";
  q?: string;
  deliveryMode?: SaleDeliveryMode;
  /** Department ids, comma-separated, as the list API reads them. */
  departmentIds?: string;
  settlementStatus?: "settled" | "unsettled" | "to_settle" | "by_hand";
  sort?: SaleListSortKey;
};

/**
 * Export filters mirroring `salesListController.fetch`. A tab
 * names the state staff see, so a Live export holds the sales that read Live, ATG sales included.
 */
export function salesListExportFilters(
  query: SalesListQuery,
  sort?: SaleListSortKey,
): SalesListExportFilters {
  const filters: SalesListExportFilters = {};
  const staffState = SALE_LENS_BUCKET[query.lens];
  if (staffState) filters.staffState = staffState;
  if (query.needsSetup) filters.needsSetup = "1";
  if (query.q !== undefined && query.q !== "") filters.q = query.q;
  if (query.delivery) filters.deliveryMode = query.delivery;
  if (query.departments?.length) filters.departmentIds = query.departments.join(",");
  if (query.settlement) filters.settlementStatus = query.settlement;
  if (sort) filters.sort = sort;
  return filters;
}
