import { presentBasketSummary } from "@/lib/basket/basket-view.vm";
import type { BasketLine, ShopFulfilmentOption } from "@auction/shop-contracts";

/**
 * The order's full cost from the lines as shop-api sends them, with framing priced as the basket
 * prices it, so checkout shows the same subtotal and total as the basket. It lives apart from the
 * basket view model because only checkout uses it, and that model is shipped to both pages.
 */
export function presentBasketViewSummary(
  lines: ReadonlyArray<BasketLine>,
  fulfilment: ShopFulfilmentOption = "uk_insured_delivery",
) {
  return presentBasketSummary(
    lines.map((line) => ({
      unitPricePence: line.unitPricePence,
      quantity: line.quantity,
      framingUnitPence: line.framing?.available ? line.framing.pricePence : 0,
    })),
    fulfilment,
  );
}
