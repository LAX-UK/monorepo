"use client";

import { trackSilentSignInResult } from "@/lib/analytics/events";
import { cookieName } from "@auction/identity-contracts/cookie-names";
import { useEffect } from "react";

const GUEST_RESULT_COOKIE = cookieName("bid_sso_result");

/** Reads redirect-strategy guest outcome set by the silent OIDC callback. */
export function SilentSignInResultEmitter() {
  useEffect(() => {
    const match = document.cookie.match(
      new RegExp(`(?:^|;\\s*)${GUEST_RESULT_COOKIE}=guest(?:;|$)`),
    );
    if (!match) return;
    document.cookie = `${GUEST_RESULT_COOKIE}=; Max-Age=0; path=/`;
    trackSilentSignInResult({ strategy: "redirect", outcome: "guest" });
  }, []);

  return null;
}
