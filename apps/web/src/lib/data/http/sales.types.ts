import type {
  SaleLotsPage,
  SaleRegistrationMineRow,
  SaleShell,
  SaleViewerState,
  SaleWithLots,
  SitemapSale,
  WithdrawnCatalogueRow,
} from "@/lib/data/http/sales.schema";
import type { Sale } from "@auction/types";

export type ListSalesQuery = {
  status?: Sale["status"];
  statuses?: Sale["status"][];
  categoryId?: string;
  /** Text to find in sale titles; the API matches it literally, ignoring case. */
  q?: string;
  limit?: number;
  offset?: number;
  /** Leave out sales flagged as test, even for staff (public pages such as Results). */
  excludeTest?: boolean;
  /** `endDesc`: most recently ended first (results). */
  sort?: "createdDesc" | "startAsc" | "endDesc";
};

export type {
  SaleViewerState,
  SaleWithLots,
  SaleShell,
  SaleLotsPage,
  SaleRegistrationMineRow,
  SitemapSale,
  WithdrawnCatalogueRow,
};

export type GetSaleLotsPageParams = {
  id: string;
  page?: number;
  pageSize?: number;
  sort?: "lot" | "priceAsc" | "priceDesc" | "endingAsc";
};
