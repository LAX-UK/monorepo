import { ShopRouteLoading } from "@/components/shop-route-loading";

/** The basket while it loads: the kit's split skeleton (lines and summary) in the basket's shell. */
export default function BasketLoading() {
  return <ShopRouteLoading variant="commerce" shellClassName="shop-page shop-page--basket" />;
}
