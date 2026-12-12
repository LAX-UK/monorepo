"use client";

import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@auction/ui/components/dropdown-menu";
import { useRef } from "react";
import {
  ACCOUNT_MENU_PRODUCTS_LABEL,
  ACCOUNT_MENU_SIGN_OUT_LABEL,
  LAX_ACCOUNT_MENU_LABEL,
} from "./account-menu/account-menu-labels.js";
import { ACCOUNT_MENU_ROW, AccountMenuLinkRow } from "./account-menu/account-menu-link-row.js";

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

/**
 * The rows inside `MarketingAccountEntry`'s dropdown for a signed-in person. Link rows and the
 * labels are shared with `AccountMenuPanel` (the slot-aware model); this stays the lean path.
 */
export function MarketingAccountMenuRows({
  displayName,
  email,
  menu,
}: {
  displayName: string;
  email: string;
  menu: MarketingAccountMenu;
}) {
  const signOutFormRef = useRef<HTMLFormElement>(null);
  const { items = [], productLinks = [], laxAccountHref, logoutHref, onNavigate } = menu;
  const otherProducts = productLinks.filter((link) => !link.current);
  const name = displayName.trim();
  return (
    <>
      <form ref={signOutFormRef} action={logoutHref} method="post" hidden />
      <div className="border-b border-nav-border px-3 py-2 dark:border-border-hairline">
        <p className="m-0 truncate font-body text-sm font-medium text-on-surface">
          {name || email}
        </p>
        {name && email ? (
          <p className="m-0 mt-0.5 truncate font-body text-xs text-on-surface-variant">{email}</p>
        ) : null}
      </div>
      <div className="py-1">
        {items.map((link, index) => (
          <AccountMenuLinkRow key={`${link.href}-${index}`} link={link} onNavigate={onNavigate} />
        ))}
        {otherProducts.length > 0 ? (
          <>
            {items.length > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuLabel className="px-3 py-1.5 font-label text-xs font-medium text-on-surface-variant">
              {ACCOUNT_MENU_PRODUCTS_LABEL}
            </DropdownMenuLabel>
            {otherProducts.map((link) => (
              <AccountMenuLinkRow
                key={link.id}
                link={{ href: link.href, label: link.label, external: true }}
                onNavigate={onNavigate}
              />
            ))}
          </>
        ) : null}
        {items.length > 0 || otherProducts.length > 0 ? <DropdownMenuSeparator /> : null}
        <AccountMenuLinkRow
          link={{ href: laxAccountHref, label: LAX_ACCOUNT_MENU_LABEL, external: true }}
          onNavigate={onNavigate}
        />
        <DropdownMenuItem
          className={ACCOUNT_MENU_ROW}
          onSelect={(event) => {
            event.preventDefault();
            signOutFormRef.current?.requestSubmit();
          }}
        >
          {ACCOUNT_MENU_SIGN_OUT_LABEL}
        </DropdownMenuItem>
      </div>
    </>
  );
}
