"use client";

import { gtmAllowed } from "@/lib/analytics/consent/categories";
import { useConsent } from "@/lib/analytics/consent/context";
import { trackPageView } from "@/lib/analytics/events";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

/** Fires `page_view` on App Router client navigations (GTM does not do this automatically). */
export function AnalyticsPageView() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { snapshot } = useConsent();
  const gtmPresent = gtmAllowed(snapshot);
  const lastKey = useRef<string | null>(null);

  // Re-fire when the tag container first becomes allowed, so the first page-view after the
  // banner is accepted lands in GA4 without requiring another navigation.
  useEffect(() => {
    if (!gtmPresent) return;
    const qs = searchParams?.toString();
    const key = qs ? `${pathname}?${qs}` : pathname;
    if (lastKey.current === key) return;
    lastKey.current = key;
    trackPageView(key);
  }, [pathname, searchParams, gtmPresent]);

  return null;
}
