import type { BasketView } from "@auction/shop-contracts";
import { formatGbpPence } from "@auction/shop-portal/vm";

/** A basket line whose live price moved since the shopper last saw it. */
export type CheckoutPriceChange = {
  lineId: string;
  title: string;
  /** "£120.00": the price the shopper saw. */
  previous: string;
  /** "£135.00": the price that would be charged now. */
  current: string;
};

/**
 * The lines whose price differs from the one on screen. Payment is only started from a basket
 * with none, so a shopper is never charged a price they have not seen.
 */
export function checkoutPriceChanges(basket: BasketView): CheckoutPriceChange[] {
  return basket.lines.flatMap((line) => {
    if (!line.priceChanged) return [];
    const previous = line.previousUnitPricePence ?? line.unitPricePence;
    const current = line.currentUnitPricePence;
    if (current == null || current === previous) return [];
    return [
      {
        lineId: line.lineId,
        title: line.productTitle ?? line.artworkTitle ?? "Item",
        previous: formatGbpPence(previous),
        current: formatGbpPence(current),
      },
    ];
  });
}

/** "Was £120.00, now £135.00." for one changed line. */
export function checkoutPriceChangeText(change: CheckoutPriceChange): string {
  return `Was ${change.previous}, now ${change.current}.`;
}
