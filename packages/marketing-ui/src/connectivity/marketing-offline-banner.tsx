"use client";

import { MarketingConnectivityBanner } from "./marketing-connectivity-banner.js";
import { useBrowserOnline } from "./use-browser-online.js";

export const MARKETING_OFFLINE_BANNER_MESSAGE =
  "You are offline. Some features may be unavailable until your connection returns.";

export type MarketingOfflineBannerProps = {
  /** The product's same-origin health route, such as `/health/live`. It must need no session. */
  probePath: string;
};

/**
 * Slim global banner when the product's own server cannot be reached (checked, not just the
 * browser flag). Mount once in the root layout.
 */
export function MarketingOfflineBanner({ probePath }: MarketingOfflineBannerProps) {
  const online = useBrowserOnline(probePath);
  if (online) return null;

  return (
    <MarketingConnectivityBanner
      tone="error"
      testId="browser-offline-banner"
      message={MARKETING_OFFLINE_BANNER_MESSAGE}
    />
  );
}
