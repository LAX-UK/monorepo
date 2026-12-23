import type { LotStaffRead, SaleStaffRead } from "@auction/domain";
import type { Lot, Sale } from "@auction/types";

/**
 * What the staff state rule reads of the records on one page of an export. Both reads are batched
 * for the whole page, so an export pays a fixed number of queries per page whatever its size.
 */
export interface IExportStaffStateReader {
  forSales(
    sales: ReadonlyArray<Pick<Sale, "id" | "status" | "startTime" | "endTime">>,
  ): Promise<Map<string, SaleStaffRead>>;
  /** An entry only for a draft lot sent to ATG, in a sale ATG owns; any other lot has none. */
  forLots(
    lots: ReadonlyArray<Pick<Lot, "id" | "status" | "saleId">>,
  ): Promise<Map<string, LotStaffRead>>;
}
