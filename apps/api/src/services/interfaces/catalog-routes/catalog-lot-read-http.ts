import type { listLotsQuerySchema } from "@auction/validators";
import type { z } from "zod";
import type { CatalogHttpJson, CatalogViewerContext } from "./catalog-read-http.js";

export type ListLotsQuery = z.infer<typeof listLotsQuerySchema>;

export interface ICatalogLotReadHttpApplicationService {
  listLots(input: { query: ListLotsQuery; viewer: CatalogViewerContext }): Promise<CatalogHttpJson>;

  archiveSummary(input: {
    endYear?: number | undefined;
  }): Promise<CatalogHttpJson>;

  archiveCount(input: {
    categoryId?: string | undefined;
    categoryIds?: string[] | undefined;
    endYear?: number | undefined;
  }): Promise<CatalogHttpJson>;

  countLots(input: {
    query: ListLotsQuery;
    viewer: CatalogViewerContext;
  }): Promise<CatalogHttpJson>;

  getLotDetail(input: { lotId: string; viewer: CatalogViewerContext }): Promise<CatalogHttpJson>;

  /** The storage terms in force today at each place that takes bookings. */
  listStorageTerms(): Promise<CatalogHttpJson>;
  getWatchCount(input: { lotId: string }): Promise<CatalogHttpJson>;

  listLotDocuments(input: { lotId: string }): Promise<CatalogHttpJson>;

  /**
   * Other public lots consigned by the same seller as this one: open lots first, then upcoming,
   * at most {@link MORE_FROM_SELLER_LIMIT}. The same for every reader, and it names no seller.
   */
  listMoreFromSeller(input: { lotId: string }): Promise<CatalogHttpJson>;
}

/** The most lots the same-seller read returns. */
export const MORE_FROM_SELLER_LIMIT = 8;
