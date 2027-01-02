/**
 * `metadata.app` on the Stripe payments of lax shop and lax art (London Art Exchange Ltd). The
 * Shop writes it; anything else reading the same Stripe account uses it to leave those alone.
 */
export const SHOP_CHECKOUT_METADATA_APP = "shop";

/** An original's Payment Link, and the Checkout Sessions and payments it makes. */
export const ORIGINAL_SALE_PAYMENT_APP = "shop_original";

export function isShopStripePaymentApp(app: string | undefined): boolean {
  return app === SHOP_CHECKOUT_METADATA_APP || app === ORIGINAL_SALE_PAYMENT_APP;
}
