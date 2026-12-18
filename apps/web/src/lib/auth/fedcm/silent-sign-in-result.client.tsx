"use client";

import { trackSilentSignInResult } from "@/lib/analytics/events";
import { useEffect } from "react";

// A conditional, not `+`: with no prefix the bundler drops the prefixed branch and leaves the bare name, exactly as before the prefix existed.
const GUEST_RESULT_COOKIE = process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX
  ? `${process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX}bid_sso_result`
  : "bid_sso_result";

/** Reads redirect-strategy guest outcome set by the silent OIDC callback. */
export function SilentSignInResultEmitter() {
  useEffect(() => {
    const match = document.cookie.match(
      process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX
        ? new RegExp(`(?:^|;\\s*)${GUEST_RESULT_COOKIE}=guest(?:;|$)`)
        : /(?:^|;\s*)bid_sso_result=guest(?:;|$)/,
    );
    if (!match) return;
    document.cookie = `${GUEST_RESULT_COOKIE}=; Max-Age=0; path=/`;
    trackSilentSignInResult({ strategy: "redirect", outcome: "guest" });
  }, []);

  return null;
}
