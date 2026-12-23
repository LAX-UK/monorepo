"use client";

import { ArtAuthLink } from "@/components/art-auth-link";
import { ArtMobileAuthSection } from "@/components/header/art-mobile-auth-section";
import { artSignInHref } from "@/lib/auth/art-reauth.vm";
import { laxAccountUrl } from "@/lib/lax-account-url";
import { buildArtAccountMenuItems } from "@/lib/layout/art-account-nav.vm";
import { FOCUS_RING } from "@auction/branding";
import type { AccountChromeState, LaxProductLinkVm } from "@auction/lax-ecosystem";
import {
  MARKETING_HEADER_CHROME,
  MarketingAccountEntry,
  MarketingAccountSheet,
  MarketingChromeIconButton,
  type MarketingHeaderTone,
  MarketingUserIcon,
  accountMenuLabel,
  headerChromeIconClass,
} from "@auction/marketing-ui";
import { cn } from "@auction/ui";
import { useState } from "react";

/**
 * The account slot's width from 1024px, the same for every visitor: room for the signed-in
 * trigger (avatar, first name, chevron), whose name is cut to fit. Guests' "Account" sits at its
 * right edge. Because the width never follows the visitor, the header does not move when the
 * browser reads who they are.
 */
export const ART_ACCOUNT_SLOT_WIDTH = "lg:w-40";

/** What the slot holds, invisibly, while the visitor is unknown or has no control to show. */
const PLACEHOLDER: AccountChromeState = {
  kind: "guest",
  loginHref: "/login",
  registerHref: "/register",
};

type ArtAccountEntryProps = {
  account: AccountChromeState;
  /**
   * The browser has read the visitor. Until then the slot keeps its place but draws nothing, so a
   * signed-in visitor never sees the guest control first. Defaults to true (a server-read visitor).
   */
  settled?: boolean;
  productLinks: LaxProductLinkVm[];
  pathname: string;
  headerTone: MarketingHeaderTone;
  /** A reply to an enquiry is waiting. */
  replyDot: boolean;
};

/**
 * The header's one account control. From 1024px it is `MarketingAccountEntry` ("Account" with a
 * guest menu, or avatar and first name); at 768-1023px it is an icon that opens the account
 * sheet, where a dropdown has too little room. Below 768px the bottom bar carries Account.
 */
export function ArtAccountEntry({
  account,
  settled = true,
  productLinks,
  pathname,
  headerTone,
  replyDot,
}: ArtAccountEntryProps) {
  // A disabled or unavailable account has no header control. The slot keeps its place, empty,
  // so nothing is drawn and then taken away, and nothing moves.
  const ready = settled && (account.kind === "guest" || account.kind === "authenticated");
  return (
    <div
      data-testid="art-header-account-slot"
      data-account-ready={ready ? "true" : "false"}
      aria-hidden={ready ? undefined : true}
      inert={!ready}
      className={cn("flex justify-end", ART_ACCOUNT_SLOT_WIDTH, !ready && "invisible")}
    >
      <AccountControl
        account={ready ? account : PLACEHOLDER}
        productLinks={productLinks}
        pathname={pathname}
        headerTone={headerTone}
        replyDot={ready && replyDot}
      />
    </div>
  );
}

function AccountControl({
  account,
  productLinks,
  pathname,
  headerTone,
  replyDot,
}: Omit<ArtAccountEntryProps, "settled">) {
  const [sheetOpen, setSheetOpen] = useState(false);
  if (account.kind === "disabled" || account.kind === "unavailable") return null;
  const signedIn = account.kind === "authenticated";
  const sheetTitle = signedIn ? account.displayName || "Account" : "Account";

  return (
    <>
      <div className="hidden min-w-0 max-w-full lg:block" data-testid="art-header-desktop-account">
        <MarketingAccountEntry
          className="max-w-full"
          viewer={signedIn ? { displayName: account.displayName, email: account.email } : null}
          signInHref={artSignInHref(pathname)}
          createAccountHref={account.kind === "guest" ? account.registerHref : "/register"}
          {...(signedIn
            ? {
                menu: {
                  items: buildArtAccountMenuItems(account.accountHref),
                  productLinks,
                  laxAccountHref: laxAccountUrl(),
                  logoutHref: account.logoutHref,
                },
              }
            : {})}
          attention={replyDot}
          headerTone={headerTone}
          renderAuthLink={({ href, className, children }) => (
            <ArtAuthLink href={href} className={className}>
              {children}
            </ArtAuthLink>
          )}
        />
      </div>
      <div className="relative lg:hidden" data-testid="art-header-tablet-account">
        <MarketingChromeIconButton
          label={`${accountMenuLabel(signedIn ? account.displayName || account.email : "")}${replyDot ? ", new reply" : ""}`}
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
          onClick={() => setSheetOpen(true)}
          className={cn(MARKETING_HEADER_CHROME, headerChromeIconClass(headerTone), FOCUS_RING)}
        >
          <MarketingUserIcon className="size-5" aria-hidden />
        </MarketingChromeIconButton>
        {replyDot ? (
          <span
            aria-hidden
            data-testid="account-entry-attention"
            className="absolute top-2 right-2 size-2 rounded-full bg-danger"
          />
        ) : null}
        <MarketingAccountSheet open={sheetOpen} onOpenChange={setSheetOpen} title={sheetTitle}>
          <ArtMobileAuthSection
            account={account}
            pathname={pathname}
            onNavigate={() => setSheetOpen(false)}
          />
        </MarketingAccountSheet>
      </div>
    </>
  );
}
