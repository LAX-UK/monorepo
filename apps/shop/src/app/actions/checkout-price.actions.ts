"use server";

import { addMerchandiseVariantToBasket, setBasketLineQuantity } from "@/app/actions/basket.actions";
import { commerceErrorMessage } from "@/lib/commerce-error-message";
import { fetchShopBasket } from "@/lib/shop-commerce.server";

/**
 * The shopper has read the new prices and accepts them. Each changed line is put back at the
 * same quantity, which takes today's price; nothing is charged here.
 */
export async function confirmCheckoutPrices(): Promise<
  { ok: true } | { ok: false; message: string }
> {
  const result = await fetchShopBasket();
  if (result.status !== "ok") {
    return { ok: false, message: "We could not read your basket. Refresh the page and try again." };
  }
  for (const line of result.data.lines) {
    if (!line.priceChanged) continue;
    const saved = line.productVariantId
      ? await addMerchandiseVariantToBasket(line.productVariantId, line.quantity)
      : line.artworkSlug
        ? await setBasketLineQuantity(line.artworkSlug, line.quantity)
        : null;
    if (!saved?.ok) {
      return {
        ok: false,
        message: commerceErrorMessage(
          saved && !saved.ok ? saved.error : null,
          "We could not update the prices. Try again from your basket.",
        ),
      };
    }
  }
  return { ok: true };
}
