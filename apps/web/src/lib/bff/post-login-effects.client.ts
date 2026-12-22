"use client";

import { trackLogin } from "@/lib/analytics/events";
import { trackSellAuthHandoff } from "@/lib/analytics/sell-funnel";
import { postAuthBroadcast } from "@/lib/auth/auth-broadcast";
import { expireSharedActingCookie } from "@/lib/legal-entity/client-acting-context";

/** Client-side effects after a successful Bid BFF hosted-login callback. */
export function runHostedPostLoginEffects(input: {
  entryIntent: string | null;
  analyticsEnabled: boolean;
  /** Result of the shared `marketingGranted()` check; the only gate for `sell_auth_handoff`. */
  marketingEnabled: boolean;
  /** Result of the shared `conversionAllowed()` check; the only gate for the login conversion. */
  conversionsEnabled: boolean;
  broadcastOnly?: boolean;
  analyticsOnly?: boolean;
}): void {
  if (input.analyticsOnly) {
    // `signed_in` for a silent sign-in fires when the post-silent notice modal is shown
    // (see SilentSignInNotice).
    if (input.conversionsEnabled && input.entryIntent !== "silent") {
      trackLogin();
    }
    if (input.analyticsEnabled && input.entryIntent === "sell" && input.marketingEnabled) {
      trackSellAuthHandoff();
    }
    return;
  }
  if (!input.broadcastOnly) {
    if (input.conversionsEnabled) trackLogin();
    if (input.analyticsEnabled && input.entryIntent === "sell" && input.marketingEnabled) {
      trackSellAuthHandoff();
    }
  }
  // The account cookie is left alone: the sign-in callback has just written the account the
  // person opens Bid as, and clearing it here would send the first page through the restore hop.
  // A cookie left by someone else on a shared device is replaced by that restore, or, when the
  // API could not answer, found unusable by the client layout, which restores it.
  // An older deployment may have set the cookie with `Domain=`; that copy would be read first.
  expireSharedActingCookie();
  postAuthBroadcast({ type: "signed-in" });
}
