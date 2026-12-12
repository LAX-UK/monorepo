"use client";

import { DropdownMenuItem } from "@auction/ui/components/dropdown-menu";
import Link from "next/link";

export const ACCOUNT_MENU_ROW =
  "min-h-11 cursor-pointer font-label text-sm font-medium text-on-surface";

export type AccountMenuRowLink = {
  href: string;
  label: string;
  /** Another site (a full URL): drawn as a plain anchor rather than a client-side link. */
  external?: boolean;
};

/** One row of the LAX product directory. */
export type AccountMenuProductLink = {
  id: string;
  href: string;
  label: string;
  /** The product the person is on; it is left out of the list. */
  current?: boolean;
};

/**
 * One link row: the one place an account menu draws a link, internal or external. Kept in its
 * own module so a header that only needs the rows does not pull in the whole menu model.
 */
export function AccountMenuLinkRow({
  link,
  onNavigate,
}: {
  link: AccountMenuRowLink;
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
