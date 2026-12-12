"use client";

import { LAX_ACCOUNT_MENU_LABEL } from "./account-menu/account-menu-model.js";
import { AccountMenuPanel } from "./account-menu/account-menu-panel.js";

export type MarketingAccountMenuLink = {
  href: string;
  label: string;
  /** Another site (a full URL): drawn as a plain anchor rather than a client-side link. */
  external?: boolean;
};

export type MarketingAccountMenuProductLink = {
  id: string;
  href: string;
  label: string;
  /** The product the person is on; it is left out of the list. */
  current?: boolean;
};

/**
 * The signed-in account menu every product shares: who is signed in, the product's own pages,
 * the other LAX products, then "LAX Account" and "Sign out", always last and always so named.
 */
export type MarketingAccountMenu = {
  /** The product's own pages, in order (e.g. Your orders; Enquiries, Favourites). */
  items?: readonly MarketingAccountMenuLink[];
  /** The LAX product directory; the current product is left out. */
  productLinks?: readonly MarketingAccountMenuProductLink[];
  /** Where LAX Account opens (profile, security, addresses for every product). */
  laxAccountHref: string;
  /** Sign out posts a form here. */
  logoutHref: string;
  /** Called when a row is chosen, e.g. to close a surrounding drawer. */
  onNavigate?: () => void;
};

export { LAX_ACCOUNT_MENU_LABEL };

/** The rows inside `MarketingAccountEntry`'s dropdown for a signed-in person. */
export function MarketingAccountMenuRows({
  displayName,
  email,
  menu,
}: {
  displayName: string;
  email: string;
  menu: MarketingAccountMenu;
}) {
  const { items, productLinks, laxAccountHref, logoutHref, onNavigate } = menu;
  return (
    <AccountMenuPanel
      displayName={displayName}
      email={email}
      laxAccountHref={laxAccountHref}
      logoutHref={logoutHref}
      {...(items ? { productLinks: items } : {})}
      {...(productLinks ? { directory: productLinks } : {})}
      {...(onNavigate ? { onNavigate } : {})}
    />
  );
}
