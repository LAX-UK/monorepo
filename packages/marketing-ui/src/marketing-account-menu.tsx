"use client";

import { LAX_PRODUCT_NAMES } from "@auction/branding";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@auction/ui/components/dropdown-menu";
import Link from "next/link";
import { useRef } from "react";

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

/** The label of the link to LAX Account, the same in every product's menu. */
export const LAX_ACCOUNT_MENU_LABEL = LAX_PRODUCT_NAMES.account;

/** The heading over the other LAX products. */
export const ACCOUNT_MENU_PRODUCTS_LABEL = "LAX products";

export const ACCOUNT_MENU_SIGN_OUT_LABEL = "Sign out";

export const ACCOUNT_MENU_ROW =
  "min-h-11 cursor-pointer font-label text-sm font-medium text-on-surface";

/**
 * One link row: the one place an account menu draws a link, internal or external. `AccountMenuPanel`
 * draws its rows with this too, so the two menus cannot drift.
 */
export function AccountMenuLinkRow({
  link,
  onNavigate,
}: {
  link: MarketingAccountMenuLink;
  onNavigate: (() => void) | undefined;
}) {
  const navigate = onNavigate ? { onClick: onNavigate } : {};
  return (
    <DropdownMenuItem asChild className={ACCOUNT_MENU_ROW}>
      {link.external ? (
        <a href={link.href} rel="noopener noreferrer" {...navigate}>
          {link.label}
        </a>
      ) : (
        <Link href={link.href} {...navigate}>
          {link.label}
        </Link>
      )}
    </DropdownMenuItem>
  );
}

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
        {items.map((link) => (
          <AccountMenuLinkRow key={link.href} link={link} onNavigate={onNavigate} />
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
