import { isAnalyticsEnabled } from "@/lib/analytics/is-enabled";
import { gtmScriptSrc } from "@/lib/analytics/providers/gtm";
import Script from "next/script";

type Props = {
  /** CSP nonce from middleware (`x-nonce`) for the external GTM script. */
  nonce: string;
  /** The stored consent cookie allows analytics (read on the server, as for `GtmNoscript`). */
  analyticsGranted: boolean;
};

/**
 * Loads `gtm.js` in production, and only once the visitor has allowed analytics cookies. The
 * Consent Mode defaults (all denied) are set earlier by `ConsentInit`, so they precede the tag.
 * Saving a choice refreshes the route (see `ConsentProvider`), so Accept renders the script
 * without a reload; a returning visitor's choice is already in the cookie on the first request.
 * Withdrawing is the opposite: unmounting this Script does not stop a running gtm.js, so
 * `ConsentProvider` stops analytics and reloads the page instead (see `stopAnalytics`).
 */
export function AnalyticsBootstrap({ nonce, analyticsGranted }: Props) {
  if (!analyticsGranted || !isAnalyticsEnabled()) return null;
  const gtmId = process.env.NEXT_PUBLIC_GTM_ID?.trim() ?? "";

  return (
    <Script
      id="gtm-loader"
      strategy="afterInteractive"
      {...(nonce ? { nonce } : {})}
      src={gtmScriptSrc(gtmId)}
    />
  );
}
