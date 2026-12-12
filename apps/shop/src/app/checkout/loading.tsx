import { ShopRouteLoading } from "@/components/shop-route-loading";

/** Checkout while it loads: the kit's split skeleton (form and summary) in the checkout shell. */
export default function CheckoutLoading() {
  return <ShopRouteLoading variant="commerce" shellClassName="shop-page shop-page--checkout" />;
}
