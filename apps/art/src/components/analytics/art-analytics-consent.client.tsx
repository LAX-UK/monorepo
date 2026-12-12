"use client";

import {
  ART_COOKIE_SETTINGS_HASH,
  type ArtConsentChoice,
  artConsentCookie,
  buildGtagInitSnippet,
  readArtConsent,
} from "@/lib/analytics/art-consent";
import { BOTTOM_BAR_ABOVE_CLASS } from "@auction/marketing-ui";
import { cn } from "@auction/ui";
import { buttonVariants } from "@auction/ui/lax/button-variants";
import Link from "next/link";
import Script from "next/script";
import { useCallback, useEffect, useState } from "react";

type ArtAnalyticsConsentProps = {
  measurementId: string;
  /** False while the cookie policy is a draft hidden on production. */
  cookiePolicyLinked: boolean;
};

function clearAnalyticsCookies() {
  const domains = ["", `; domain=.${window.location.hostname.replace(/^www\./, "")}`];
  for (const name of document.cookie.split(";").map((part) => part.split("=")[0]?.trim())) {
    if (!name?.startsWith("_ga")) continue;
    for (const domain of domains) {
      document.cookie = `${name}=; Max-Age=0; Path=/${domain}`;
    }
  }
}

/**
 * Cookie banner plus GA4, which loads only after the visitor accepts analytics cookies. The stored
 * choice is read in the browser (the layout's HTML is shared between visitors), so the banner opens
 * after hydration for a visitor who has not chosen yet, and never flashes for one who has.
 */
export function ArtAnalyticsConsent({
  measurementId,
  cookiePolicyLinked,
}: ArtAnalyticsConsentProps) {
  const [choice, setChoice] = useState<ArtConsentChoice | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const stored = readArtConsent(document.cookie);
    setChoice(stored);
    setOpen(stored === null);
    const openFromHash = () => {
      if (window.location.hash !== ART_COOKIE_SETTINGS_HASH) return;
      setOpen(true);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);

  const decide = useCallback(
    (next: ArtConsentChoice) => {
      document.cookie = artConsentCookie(next, window.location.protocol === "https:");
      if (next === "denied") {
        (window as unknown as Record<string, unknown>)[`ga-disable-${measurementId}`] = true;
        clearAnalyticsCookies();
      }
      setChoice(next);
      setOpen(false);
    },
    [measurementId],
  );

  return (
    <>
      {choice === "granted" ? (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`}
            strategy="afterInteractive"
          />
          <Script id="art-gtag-init" strategy="afterInteractive">
            {buildGtagInitSnippet(measurementId)}
          </Script>
        </>
      ) : null}
      {open ? (
        <section
          aria-label="Cookie consent"
          className={cn("fixed inset-x-0 z-50 flex justify-center p-4", BOTTOM_BAR_ABOVE_CLASS)}
          data-testid="art-cookie-consent"
        >
          <div className="flex w-full max-w-3xl flex-col gap-4 rounded-lg border border-outline-variant/60 bg-surface p-5 shadow-lg sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm leading-relaxed text-on-surface-variant">
              We use essential cookies to run this site. With your permission we also use Google
              Analytics to understand how it is used.
              {cookiePolicyLinked ? (
                <>
                  {" "}
                  <Link
                    href="/legal/cookies"
                    className="art-focus-ring rounded-sm text-link underline"
                  >
                    Cookie policy
                  </Link>
                </>
              ) : null}
            </p>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                className={cn(buttonVariants({ variant: "secondary" }), "flex-1 sm:flex-none")}
                onClick={() => decide("denied")}
              >
                Reject
              </button>
              <button
                type="button"
                className={cn(buttonVariants({ variant: "secondary" }), "flex-1 sm:flex-none")}
                onClick={() => decide("granted")}
              >
                Accept
              </button>
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
