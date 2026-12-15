import {
  type CheckoutPriceChange,
  checkoutPriceChanges,
} from "@/lib/checkout/checkout-price-recheck";
import { fetchShopBasket } from "@/lib/shop-commerce.server";

/**
 * Reads the basket again, on the server, just before payment starts. Anything that cannot be
 * read is left to shop-api, which also refuses a changed price; this adds the lines to name.
 */
export async function recheckCheckoutPrices(basketId: string): Promise<CheckoutPriceChange[]> {
  const result = await fetchShopBasket();
  if (result.status !== "ok" || result.data.basketId !== basketId) return [];
  return checkoutPriceChanges(result.data);
}
