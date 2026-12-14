import { retiredShopAccountPageDestination } from "@/lib/account/shop-account-routes";
import { permanentRedirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** The collection lives in the lax account portfolio. */
export default function ShopAccountCollectionRedirect() {
  permanentRedirect(retiredShopAccountPageDestination("collection", null));
}
