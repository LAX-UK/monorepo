import { isLiveAtgDraftLot } from "@/lib/catalog/is-atg-run-lot";
import { isPublicCatalogLot, isPublicCatalogSale } from "@/lib/catalog/public-catalog-visibility";
import type { Lot, Sale } from "@auction/types";

/** Lots a home section may preview: on sale or coming up, never sold, withdrawn or draft. */
const PREVIEW_STATUSES: ReadonlySet<Lot["status"]> = new Set(["active", "scheduled"]);

/**
 * A lot still to be sold: on sale or coming up, or a lot of an ATG-run sale that is live there
 * (those stay drafts on LAX and carry ATG's state instead).
 */
export function isOpenLot(lot: Lot): boolean {
  return PREVIEW_STATUSES.has(lot.status) || isLiveAtgDraftLot(lot);
}

/** The catalogue is out once the sale is open to the public, scheduled or live. */
export function saleCatalogueIsOut(sale: Sale): boolean {
  return (sale.status === "scheduled" || sale.status === "active") && isPublicCatalogSale(sale);
}

/**
 * Whether a card may show this lot: its sale's catalogue is out, the lot is public, still to be
 * sold, and has a photograph (a card without one would be a blank mat).
 */
export function isPreviewableLot(lot: Lot, sale: Sale): boolean {
  if (!saleCatalogueIsOut(sale) || !lot.images[0]) return false;
  // An ATG-run sale is shown as live or upcoming, so its draft lots no longer pass the public
  // catalogue rule against it; ATG's own tag on the lot says it is public and open.
  return isLiveAtgDraftLot(lot) || (isOpenLot(lot) && isPublicCatalogLot(lot, sale));
}
