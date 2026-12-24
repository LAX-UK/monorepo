import { withShopMenuAsides } from "@/components/header/merge-shop-menu-asides";
import { buildShopDesktopMenuSections } from "@/components/header/shop-desktop-sections";
import { ShopHeaderClient } from "@/components/header/shop-header.client";
import { buildShopMenuAsides } from "@/components/header/shop-menu-asides";
import { shopFinishPaying } from "@/lib/account/shop-orders.vm";
import { loadShopFamilyLinks } from "@/lib/ecosystem/product-directory.server";
import { loadShopAccountChromeState } from "@/lib/ecosystem/shop-account-chrome.server";
import { toShopHeaderNav, toShopMenuTiles } from "@/lib/header-menus/shop-menu-catalogue";
import { loadShopMenuCatalogue } from "@/lib/header-menus/shop-menu-catalogue.server";
import { loadShopCatalogueImageOrigins } from "@/lib/media/catalogue-image.server";
import { fetchShopBasket, listShopOrders } from "@/lib/shop-commerce.server";
import { isShopMerchandiseEnabled } from "@/lib/shop-runtime-flags";
import { createCatalogueImageResolver } from "@auction/shop-contracts";

/** Server composition root — session + product directory VMs, client island for mobile nav. */
export async function ShopHeader() {
  const [account, familyLinks, basket, catalogue] = await Promise.all([
    loadShopAccountChromeState(),
    Promise.resolve(loadShopFamilyLinks()),
    fetchShopBasket(),
    loadShopMenuCatalogue(),
  ]);
  // The Account dot: a signed-in shopper has an unpaid checkout still reserved. A failed read
  // shows no dot rather than an error in the chrome.
  const accountNeedsAction =
    account.kind === "authenticated" &&
    (await listShopOrders().then(
      (orders) => orders.status === "ok" && shopFinishPaying(orders.data, new Date()) !== null,
      () => false,
    ));
  const basketCount =
    basket.status === "ok"
      ? basket.data.lines.reduce((total, line) => total + line.quantity, 0)
      : 0;

  // The phone menu's names and the desktop tiles are both mapped from the one catalogue read.
  const navData = toShopHeaderNav(catalogue);
  const menuTiles = toShopMenuTiles(catalogue);
  const resolveImage = createCatalogueImageResolver("shop", loadShopCatalogueImageOrigins());
  const merchandiseEnabled = isShopMerchandiseEnabled();
  // The tiles and the sections they sit in are put together here, on the server.
  const desktopSections = withShopMenuAsides(
    buildShopDesktopMenuSections(merchandiseEnabled, navData),
    buildShopMenuAsides(menuTiles, resolveImage),
  );

  return (
    <ShopHeaderClient
      account={account}
      familyLinks={familyLinks}
      basketCount={basketCount}
      accountNeedsAction={accountNeedsAction}
      merchandiseEnabled={merchandiseEnabled}
      navData={navData}
      desktopSections={desktopSections}
    />
  );
}
