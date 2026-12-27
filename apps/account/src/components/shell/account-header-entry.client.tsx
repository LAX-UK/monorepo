"use client";

import { MarketingAccountEntry } from "@auction/marketing-ui";
import type { AccountViewer } from "./account-viewer";

/** Where the sign-in route sends the person once they are in. */
const SIGN_IN_HREF = "/api/auth/login?returnTo=/account";

/**
 * lax account's account control in the header, the same entry the other lax headers wear: "Account"
 * with Sign in and Create account when signed out (the issuer's one page offers both), the avatar
 * (with the first name from 768px) and the shared menu when signed in, which has no lax account row
 * because this is lax account. Sign in starts a server redirect, so it is a
 * plain link that is never prefetched.
 */
export function AccountHeaderEntry({ viewer }: { viewer: AccountViewer | null }) {
  return (
    <MarketingAccountEntry
      viewer={viewer ? { displayName: viewer.displayName, email: viewer.email ?? "" } : null}
      signInHref={SIGN_IN_HREF}
      createAccountHref={SIGN_IN_HREF}
      menu={{ laxAccountHref: null, logoutHref: "/api/auth/logout" }}
      avatarOnlyOnPhone
      renderAuthLink={({ href, className, children }) => (
        <a href={href} className={className}>
          {children}
        </a>
      )}
    />
  );
}
