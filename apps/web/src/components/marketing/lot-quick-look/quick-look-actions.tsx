"use client";

import { useShareLink } from "@/lib/lot-page/use-share-link";
import { useWatchlistToggle } from "@/lib/watchlist/use-watchlist-toggle";
import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";
import { Check, Heart, Share2 } from "lucide-react";

/** Both icon actions are one 44px kit secondary icon button, so they read as a pair. */
const ICON_BUTTON_CLASS = "size-lax-control-lg";

/**
 * The saved state is the Bid accent, never the live red: an outline heart that fills only once
 * the lot is saved. Bid navy has a lighter twin on dark surfaces.
 */
const SAVED_HEART_CLASS =
  "fill-[light-dark(var(--brand-accent-bid),var(--brand-accent-bid-on-dark))] stroke-[light-dark(var(--brand-accent-bid),var(--brand-accent-bid-on-dark))]";

type WatchProps = {
  lotId: string;
  lotTitle: string;
  initialWatching: boolean;
  isAuthenticated: boolean;
  loginNextPath: string;
  /** Signed out: sign-in replaces the quick look's history entry instead of adding one. */
  onSignInNavigate: (href: string) => void;
};

/** The save toggle: an outline heart, filled in the Bid accent when saved, with `aria-pressed`. */
export function QuickLookWatchButton({
  lotId,
  lotTitle,
  initialWatching,
  isAuthenticated,
  loginNextPath,
  onSignInNavigate,
}: WatchProps) {
  const { watching, busy, error, announce, toggle, loginHref } = useWatchlistToggle({
    lotId,
    initialWatching,
    isAuthenticated,
    loginNextPath,
  });

  if (!isAuthenticated) {
    return (
      <Button
        variant="secondary"
        className={ICON_BUTTON_CLASS}
        aria-label={`Sign in to watch ${lotTitle}`}
        onClick={() => onSignInNavigate(loginHref)}
      >
        <Heart aria-hidden />
      </Button>
    );
  }

  return (
    <>
      <Button
        variant="secondary"
        className={ICON_BUTTON_CLASS}
        aria-pressed={watching}
        aria-label={watching ? `Stop watching ${lotTitle}` : `Watch ${lotTitle}`}
        disabled={busy}
        onClick={() => void toggle()}
      >
        <Heart
          aria-hidden
          data-saved={watching ? "" : undefined}
          className={cn(
            "transition-[fill,stroke] motion-reduce:transition-none",
            watching ? SAVED_HEART_CLASS : "fill-transparent",
          )}
        />
      </Button>
      <output className="sr-only" aria-live="polite">
        {error ?? announce ?? ""}
      </output>
    </>
  );
}

/** Share, the same kit icon button as the heart: the share sheet, or a copied link. */
export function QuickLookShareButton({ url, title }: { url: string; title: string }) {
  const { status, share } = useShareLink({ url, title });
  return (
    <>
      <Button
        variant="secondary"
        className={ICON_BUTTON_CLASS}
        aria-label={`Share ${title}`}
        onClick={() => void share()}
      >
        {status === "copied" ? <Check aria-hidden /> : <Share2 aria-hidden />}
      </Button>
      <output className="sr-only" aria-live="polite">
        {status === "copied" ? "Link copied" : status === "error" ? "Couldn't copy the link" : ""}
      </output>
    </>
  );
}
