import { saleAllowsWebBidding } from "@/lib/sale-mode";
import type { SaleDeliveryMode } from "@auction/types";

/** What the lot page draws: the lot template, or the notice for a lot whose sale did not load. */
export type LotPageLayout = "template" | "sale_unavailable";

export type LotPageRouteInput = {
  /** A lot run on ATG, which LAX shows read-only. */
  atgReadOnlyCatalog: boolean;
  saleId: string | null | undefined;
  saleLoaded: boolean;
};

/**
 * Every sale draws the lot template, whether it takes bids online, in the room or both. Only a lot
 * whose sale could not be loaded has nothing to draw it from.
 */
export function chooseLotPageLayout(input: LotPageRouteInput): LotPageLayout {
  return !input.atgReadOnlyCatalog && input.saleId && !input.saleLoaded
    ? "sale_unavailable"
    : "template";
}

/**
 * Whether the lot's sale has a room whose live feed the page follows: hybrid and in-room-only
 * sales do, an online sale has none. A lot run on ATG never does.
 */
export function lotHasRoom(input: {
  atgReadOnlyCatalog: boolean;
  isHybridSale: boolean;
  isOnsiteSale: boolean;
}): boolean {
  return !input.atgReadOnlyCatalog && (input.isHybridSale || input.isOnsiteSale);
}

/**
 * Whether a sale of this delivery mode has a room whose live state is read on the server for the
 * first paint: hybrid sales and in-room-only sales (which take no web bids). `null` when the lot
 * has no sale.
 */
export function saleHasRoomFeed(mode: SaleDeliveryMode | null | undefined): boolean {
  return mode != null && (mode === "hybrid" || !saleAllowsWebBidding(mode));
}
