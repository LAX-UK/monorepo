"use client";

/**
 * Rows and labels for `AccountMenuPanel`.
 *
 * These deliberately duplicate a few lines of `../marketing-account-menu.tsx` (the row class,
 * the "LAX products" and "Sign out" labels, and the link row). That file is loaded by every
 * header, so exporting more from it would grow every page's first-load JavaScript; keeping
 * the panel's copies here leaves it untouched.
 */

import { DropdownMenuItem } from "@auction/ui/components/dropdown-menu";
import Link from "next/link";
import type { MarketingAccountMenuLink } from "../marketing-account-menu.js";

/** The heading over the other LAX products. */
export const ACCOUNT_MENU_PRODUCTS_LABEL = "LAX products";

export const ACCOUNT_MENU_SIGN_OUT_LABEL = "Sign out";

export const ACCOUNT_MENU_ROW =
  "min-h-11 cursor-pointer font-label text-sm font-medium text-on-surface";

/** One link row, internal or external. */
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
