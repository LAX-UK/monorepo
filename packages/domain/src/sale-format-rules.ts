import type { SaleDeliveryMode } from "@auction/types";
import type { HowToBid } from "./sale-how-to-bid.js";

type SaleFormatFields = {
  deliveryMode?: SaleDeliveryMode | undefined;
  sellingPlatform?: string | undefined;
};

/**
 * The format a visitor is shown for a sale. A sale run on ATG is an online sale to every visitor:
 * it is bid on at ATG, never in a saleroom, so it is online whatever format its record carries.
 * A sale with no format reads as in the room, as its label does.
 */
export function publicDeliveryMode(sale: SaleFormatFields): SaleDeliveryMode {
  if (sale.sellingPlatform === "atg") return "online";
  return sale.deliveryMode ?? "onsite";
}

/** Whether a sale can be bid on in this way. A hybrid sale is both; an ATG sale is online only. */
export function saleOffersHowToBid(sale: SaleFormatFields, way: HowToBid): boolean {
  const mode = publicDeliveryMode(sale);
  return mode === "hybrid" || mode === way;
}
