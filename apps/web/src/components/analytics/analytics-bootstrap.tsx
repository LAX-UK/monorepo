"use client";

import { useConsent } from "@/lib/analytics/consent/context";
import { isAnalyticsEnabled } from "@/lib/analytics/is-enabled";
import { gtmScriptSrc } from "@/lib/analytics/providers/gtm";
import Script from "next/script";

type Props = {
  /** CSP nonce from middleware (`x-nonce`) for the external GTM script. */
  nonce: string;
};

/**
 * Loads `gtm.js` in production, and only once the visitor has allowed analytics cookies. The
 * Consent Mode defaults (all denied) are set earlier by `ConsentInit`, so they precede the tag.
 * Accepting renders the script straight away, with no reload; a returning visitor's stored
 * choice is read from the cookie on the server.
 */
export function AnalyticsBootstrap({ nonce }: Props) {
  const { snapshot } = useConsent();
  const gtmId = process.env.NEXT_PUBLIC_GTM_ID?.trim() ?? "";

  if (!gtmId || !isAnalyticsEnabled() || snapshot?.analytics !== true) return null;

  return (
    <Script
      id="gtm-loader"
      strategy="afterInteractive"
      {...(nonce ? { nonce } : {})}
      src={gtmScriptSrc(gtmId)}
    />
  );
}
