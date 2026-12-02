"use client";

import { useShareLink } from "@/lib/lot-page/use-share-link";
import { useWatchlistToggle } from "@/lib/watchlist/use-watchlist-toggle";
import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";
import { Check, Heart, Share2 } from "lucide-react";

/**
 * The saved state is the product accent (the Bid accent here), never the live red: an outline
 * heart that fills only once the lot is saved, as the lot card's heart does.
 */
const SAVED_HEART_CLASS = "fill-product-accent stroke-product-accent";

type WatchProps = {
  lotId: string;
  lotTitle: string;
  initialWatching: boolean;
  isAuthenticated: boolean;
  loginNextPath: string;
  /** Signed out: sign-in replaces the quick look's history entry instead of adding one. */
  onSignInNavigate: (href: string) => void;
  /** Told the lot's saved state once a toggle has gone through. */
  onWatchingChange?: (watching: boolean) => void;
};

/** The save toggle: an outline heart, filled in the Bid accent when saved, with `aria-pressed`. */
export function QuickLookWatchButton({
  lotId,
  lotTitle,
  initialWatching,
  isAuthenticated,
  loginNextPath,
  onSignInNavigate,
  onWatchingChange,
}: WatchProps) {
  const { watching, busy, error, announce, toggle, loginHref } = useWatchlistToggle({
    lotId,
    initialWatching,
    isAuthenticated,
    loginNextPath,
    ...(onWatchingChange ? { onWatchingChange } : {}),
  });

  if (!isAuthenticated) {
    return (
      <Button
        variant="secondary"
        size="icon-lg"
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
        size="icon-lg"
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
        size="icon-lg"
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
