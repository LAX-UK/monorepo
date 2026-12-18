"use client";

import { trackSilentSignInResult } from "@/lib/analytics/events";
import { useEffect } from "react";

// biome-ignore lint/style/useTemplate: a plain `+` folds to the bare cookie name in the browser bundle when no prefix is set; a template literal does not.
const GUEST_RESULT_COOKIE = (process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ?? "") + "bid_sso_result";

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
