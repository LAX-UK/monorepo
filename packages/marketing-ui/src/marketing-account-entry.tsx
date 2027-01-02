"use client";

import { FOCUS_RING } from "@auction/branding";
import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import { cn } from "@auction/ui";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@auction/ui/lax/menu-primitives";
import Link from "next/link";
import type { ReactNode } from "react";
import { accountMenuLabel, accountTriggerName } from "./account-display-name.js";
import { cutAccountEntryName } from "./account-entry-name.js";
import { MARKETING_HEADER_CHROME, type MarketingHeaderTone } from "./header/header-chrome-tone.js";
import { LaxAvatar, type LaxAvatarPerson } from "./lax-avatar.js";
import { type MarketingAccountMenu, MarketingAccountMenuRows } from "./marketing-account-menu.js";
import { MarketingChevronDownIcon, MarketingUserIcon } from "./marketing-icons.js";

export type MarketingAccountEntryViewer = LaxAvatarPerson;

export type MarketingAccountEntryProps = {
  /** `null` when signed out. */
  viewer: MarketingAccountEntryViewer | null;
  signInHref: string;
  createAccountHref: string;
  /**
   * Signed in: the shared menu (identity, the product's pages, other LAX products, LAX Account,
   * Sign out). Every product's menu is built from this.
   */
  menu?: MarketingAccountMenu;
  /**
   * Signed in: a whole menu body in place of `menu`, for LAX Bid's account switcher until it moves
   * onto the shared menu. Ignored when `menu` is given.
   */
  menuItems?: ReactNode;
  /** Signed out: the line above the buttons. */
  signedOutIntro?: string;
  signInLabel?: string;
  createAccountLabel?: string;
  /**
   * Signed in: what the button shows in place of the avatar, first name and chevron, for a
   * product whose account is more than the person (an organisation they act for). Pair it with
   * `triggerLabel`.
   */
  triggerContent?: ReactNode;
  /**
   * The accessible name of a `triggerContent` button that switches accounts (LAX Bid's "Your
   * accounts, …"). Every other signed-in button is named "Account menu, {name}".
   */
  triggerLabel?: string;
  /**
   * Signed in: below 768px the button shows the avatar alone (still named "Account menu, {name}"),
   * for a header that has little room on a phone.
   */
  avatarOnlyOnPhone?: boolean;
  /** Shows a dot on the entry while something needs the person. */
  attention?: boolean;
  /** Renders the Sign in and Create account links, e.g. a plain anchor for auth-start routes. */
  renderAuthLink?: (props: { href: string; className: string; children: ReactNode }) => ReactNode;
  headerTone?: MarketingHeaderTone;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  /** Signed in: the menu's width class (default 16rem), for a product body that needs more room. */
  width?: string;
};

const DEFAULT_INTRO = `One ${LAX_PRODUCT_NAMES.account} for ${LAX_PRODUCT_NAMES.art}, ${LAX_PRODUCT_NAMES.shop} and ${LAX_PRODUCT_NAMES.bid}`;

const CREATE_ACCOUNT_ROW = "min-h-11 cursor-pointer justify-center font-label text-sm font-medium";

/**
 * The primary action as a menu row. Moving to a row with the pointer or the keyboard focuses it,
 * so the focused fill stays the call to action's, and the pointer's hover and press fills (the
 * shared primary button's) are stated over the focused one. The keyboard ring needs its own
 * outline style because every menu item sets `outline-none`.
 */
const SIGN_IN_ROW = cn(
  "min-h-11 cursor-pointer justify-center bg-cta-bg px-3 py-2 font-label text-sm font-semibold text-cta-on focus:bg-cta-bg",
  "hover:focus:bg-[var(--color-cta-bg-hover,color-mix(in_srgb,var(--color-cta-bg)_82%,var(--color-cta-on)))]",
  "active:focus:bg-[var(--color-cta-bg-pressed,color-mix(in_srgb,var(--color-cta-bg)_70%,var(--color-cta-on)))]",
  FOCUS_RING,
  "focus-visible:outline-solid",
);

/**
 * The header's single account control. Signed out it is a person icon and "Account" that opens a
 * small menu (what the account is, Sign in, Create account). Signed in it is the avatar, the
 * first name (cut at 12 characters) and a chevron that opens the account menu. The button is
 * named "Account menu, {name}" in every product.
 */
export function MarketingAccountEntry({
  viewer,
  signInHref,
  createAccountHref,
  menu,
  menuItems,
  triggerContent,
  triggerLabel,
  signedOutIntro = DEFAULT_INTRO,
  signInLabel = "Sign in",
  createAccountLabel = "Create account",
  attention = false,
  avatarOnlyOnPhone = false,
  renderAuthLink,
  headerTone = "on-light",
  open,
  onOpenChange,
  className,
  width = "w-[min(100vw-2rem,16rem)]",
}: MarketingAccountEntryProps) {
  const onDark = headerTone === "on-dark";
  const text = onDark ? "text-hero-foreground" : "text-on-surface";
  const menuProps =
    open !== undefined && onOpenChange
      ? { open, onOpenChange }
      : onOpenChange
        ? { onOpenChange }
        : {};
  // The links carry no classes: the menu item merges its own and the row's, so each conflict is
  // settled there. Classes on the link would only be appended after the item's.
  const authLink = (href: string, children: ReactNode) =>
    renderAuthLink ? (
      renderAuthLink({ href, className: "", children })
    ) : (
      <Link href={href}>{children}</Link>
    );
  const dot = attention ? (
    <span
      aria-hidden
      data-testid="account-entry-attention"
      className="absolute top-2 left-6 size-2 rounded-full bg-danger"
    />
  ) : null;

  const trigger = viewer ? (
    <button
      type="button"
      aria-label={triggerLabel ?? accountMenuLabel(viewer.displayName.trim() || viewer.email)}
      className={cn(
        MARKETING_HEADER_CHROME,
        "relative inline-flex min-h-11 items-center gap-2 rounded-sm px-1 font-label text-sm font-medium",
        avatarOnlyOnPhone && "max-md:min-w-11 max-md:justify-center",
        text,
        FOCUS_RING,
        className,
      )}
    >
      {triggerContent ?? (
        <>
          <LaxAvatar person={viewer} size="md" tone={headerTone} />
          {/* Truncates only when the product caps the trigger's width (lax.art's account slot). */}
          <span
            data-testid="account-entry-name"
            className={cn("min-w-0 truncate", avatarOnlyOnPhone && "max-md:hidden")}
          >
            {cutAccountEntryName(accountTriggerName(viewer.displayName, viewer.email))}
          </span>
          <MarketingChevronDownIcon
            className={cn("size-4 shrink-0", avatarOnlyOnPhone && "max-md:hidden")}
          />
        </>
      )}
      {dot}
    </button>
  ) : (
    <button
      type="button"
      aria-label={accountMenuLabel("")}
      className={cn(
        MARKETING_HEADER_CHROME,
        "relative inline-flex min-h-11 items-center gap-1.5 rounded-sm px-1 font-label text-sm font-medium",
        text,
        FOCUS_RING,
        className,
      )}
    >
      <MarketingUserIcon />
      <span>Account</span>
      {dot}
    </button>
  );

  return (
    <DropdownMenu {...menuProps}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={`p-0 ${width}`}>
        {viewer ? (
          menu ? (
            <MarketingAccountMenuRows
              displayName={viewer.displayName}
              email={viewer.email}
              menu={menu}
            />
          ) : (
            menuItems
          )
        ) : (
          <div className="flex flex-col gap-3 p-3">
            <p className="m-0 font-body text-sm text-on-surface">{signedOutIntro}</p>
            <DropdownMenuItem asChild className={SIGN_IN_ROW}>
              {authLink(signInHref, signInLabel)}
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={CREATE_ACCOUNT_ROW}>
              {authLink(createAccountHref, createAccountLabel)}
            </DropdownMenuItem>
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
