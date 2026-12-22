"use client";

import { useConsent } from "@/lib/analytics/consent/context";
import { MARKETING_PAGE_GUTTER_X } from "@/lib/marketing/chrome";
import { useSignInNoticeActive } from "@/lib/ui/first-visit-overlays";
import { Button } from "@auction/ui/lax/button";
import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
import { TextLink } from "@auction/ui/lax/text-link";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";
import { type FocusEvent, useCallback, useEffect, useRef } from "react";

/**
 * Not modal, so focus is never trapped. When a choice removes the banner, focus goes back to where
 * the person was before they reached it, instead of falling to the top of the page.
 */
function useRestoreFocusOnDismiss() {
  const origin = useRef<HTMLElement | null>(null);
  useEffect(
    () => () => {
      const target = origin.current;
      queueMicrotask(() => {
        const active = document.activeElement;
        if (target?.isConnected && (!active || active === document.body)) {
          target.focus({ preventScroll: true });
        }
      });
    },
    [],
  );
  return useCallback((event: FocusEvent<HTMLElement>) => {
    const from = event.relatedTarget;
    if (from instanceof HTMLElement && !event.currentTarget.contains(from)) origin.current = from;
  }, []);
}

/**
 * The first-visit cookie banner: three equal choices, a plain sentence and the policy link. A slim
 * bar along the bottom edge from 768px, and a card above the bottom edge on a phone. It renders
 * inside the dock, which owns the position and the reserved space.
 */
export function ConsentBar() {
  const { showBanner } = useConsent();
  const signInNoticeActive = useSignInNoticeActive();
  if (!showBanner || signInNoticeActive) return null;
  return <CookieBanner />;
}

function CookieBanner() {
  const { acceptAll, rejectAll, openPreferences, askingAboutMarketing } = useConsent();
  const rememberOrigin = useRestoreFocusOnDismiss();
  return (
    <section
      aria-label="Cookies"
      data-cookie-banner=""
      onFocus={rememberOrigin}
      {...laxDensityAttributes("client")}
      className={cn(
        "pointer-events-auto mx-2 mb-2 rounded-lax-card border border-lax-line bg-lax-raised max-md:p-3 font-lax text-lax-fg shadow-lax-md",
        "md:mx-0 md:mb-0 md:rounded-none md:border-x-0 md:border-b-0 md:shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.18)]",
      )}
    >
      <div
        className={cn(
          "md:mx-auto md:flex md:max-w-[var(--container-max,1440px)] md:items-center md:gap-8 md:py-3.5",
          // The same container and gutters as the header and footer; the phone card pads itself.
          MARKETING_PAGE_GUTTER_X,
          "max-md:px-0",
        )}
      >
        <p className="mb-2 text-lax-13 leading-5 text-lax-muted md:mb-0 md:max-w-[760px] md:flex-1">
          {askingAboutMarketing ? "We've added a choice for advertising cookies. " : null}
          Essential cookies keep lax bid running. Analytics and advertising cookies need your
          permission.{" "}
          <TextLink href="/cookies" Link={Link}>
            Cookie policy
          </TextLink>
        </p>
        <div className="grid grid-cols-3 gap-2 md:ml-auto md:flex-none">
          <Button
            type="button"
            variant="secondary"
            className="md:min-w-32 max-md:px-2"
            onClick={() => void acceptAll()}
          >
            Accept all
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="md:min-w-32 max-md:px-2"
            onClick={() => void rejectAll()}
          >
            Reject all
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="md:min-w-32 max-md:px-2"
            onClick={openPreferences}
          >
            Cookie settings
          </Button>
        </div>
      </div>
    </section>
  );
}
