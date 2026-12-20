import { isPublicCatalogLot, isPublicCatalogSale } from "@/lib/catalog/public-catalog-visibility";
import type { Lot, Sale } from "@auction/types";
import { PUBLIC_BROWSE_LOT_STATUSES, type PublicCatalogSaleContext } from "@auction/validators";

/** Lots a home section may preview: on sale or coming up, never sold, withdrawn or draft. */
const PREVIEW_STATUSES: ReadonlySet<Lot["status"]> = new Set(PUBLIC_BROWSE_LOT_STATUSES);

/** The catalogue is out once the sale is open to the public, scheduled or live. */
export function saleCatalogueIsOut(sale: PublicCatalogSaleContext): boolean {
  return (sale.status === "scheduled" || sale.status === "active") && isPublicCatalogSale(sale);
}

/**
 * Whether a card may show this lot: its sale's catalogue is out, the lot is public, still to be
 * sold, and has a photograph (a card without one would be a blank mat).
 */
export function isPreviewableLot(lot: Lot, sale: Sale): boolean {
  return (
    saleCatalogueIsOut(sale) &&
    PREVIEW_STATUSES.has(lot.status) &&
    isPublicCatalogLot(lot, sale) &&
    Boolean(lot.images[0])
  );
}
