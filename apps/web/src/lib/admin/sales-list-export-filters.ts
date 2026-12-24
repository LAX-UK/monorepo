import { type StaffSaleBucket, staffSaleBucketOfStatus } from "@auction/domain";
import type { SaleDeliveryMode } from "@auction/types";
import type { SalesListQuery } from "./list-controllers/sales-list-query";
import type { SaleListSortKey } from "./sales-list-sort";

export type SalesListExportFilters = {
  /** The state staff see, as the list's tab names it. */
  staffState?: StaffSaleBucket;
  needsSetup?: "1";
  q?: string;
  deliveryMode?: SaleDeliveryMode;
  settlementStatus?: "settled" | "unsettled";
  sort?: SaleListSortKey;
};

/**
 * Export filters mirroring `salesListController.fetch` (export schema has no `lifecycle`). A tab
 * names the state staff see, so a Live export holds the sales that read Live, ATG sales included.
 */
export function salesListExportFilters(
  query: SalesListQuery,
  sort?: SaleListSortKey,
): SalesListExportFilters {
  const life = query.lifecycle;
  const settlementStatus =
    life === "closed"
      ? ("unsettled" as const)
      : life === "settled"
        ? ("settled" as const)
        : undefined;

  const filters: SalesListExportFilters = {};
  if (query.status !== undefined) filters.staffState = staffSaleBucketOfStatus(query.status);
  else if (settlementStatus) filters.staffState = "ended";
  if (query.needsSetup) filters.needsSetup = "1";
  if (query.q !== undefined && query.q !== "") filters.q = query.q;
  if (query.delivery) filters.deliveryMode = query.delivery;
  if (settlementStatus) filters.settlementStatus = settlementStatus;
  if (sort) filters.sort = sort;
  return filters;
}
