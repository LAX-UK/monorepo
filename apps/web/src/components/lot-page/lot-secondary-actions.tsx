"use client";

import { useLotPageViewContext } from "@/components/lot-page/lot-page-view-context";
import { useLotPageViewerOptional } from "@/lib/lot-page/lot-page-viewer-context";
import { useShareLink } from "@/lib/lot-page/use-share-link";
import { useWatchlistToggle } from "@/lib/watchlist/use-watchlist-toggle";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Check, Heart, Share2 } from "lucide-react";
import Link from "next/link";

type Props = {
  lotId: string;
  title: string;
  shareUrl: string;
  initialWatching: boolean;
  signedIn: boolean;
  lotPath: string;
  /** False for a lot run on ATG once bidding on it has closed: the Watch button is left out. */
  watchable?: boolean;
};

function WatchButton({
  lotId,
  initialWatching,
  signedIn,
  lotPath,
}: Pick<Props, "lotId" | "initialWatching" | "signedIn" | "lotPath">) {
  const { watching, busy, error, announce, toggle, loginHref } = useWatchlistToggle({
    lotId,
    initialWatching,
    isAuthenticated: signedIn,
    loginNextPath: lotPath,
  });

  if (!signedIn) {
    return (
      <ButtonLink
        href={loginHref}
        Link={Link}
        variant="secondary"
        icon={<Heart aria-hidden />}
        aria-label="Sign in to watch this lot"
        className="w-full"
      >
        Watch
      </ButtonLink>
    );
  }
  return (
    <>
      <Button
        variant="secondary"
        loading={busy}
        aria-pressed={watching}
        icon={<Heart aria-hidden className={watching ? "fill-current" : undefined} />}
        onClick={() => void toggle()}
        className="w-full"
      >
        {watching ? "Watching" : "Watch"}
      </Button>
      <output className="sr-only" aria-live="polite">
        {error ?? announce ?? ""}
      </output>
    </>
  );
}

function ShareButton({ url, title }: { url: string; title: string }) {
  const { status, share } = useShareLink({ url, title });
  return (
    <>
      <Button
        variant="secondary"
        icon={status === "copied" ? <Check aria-hidden /> : <Share2 aria-hidden />}
        onClick={() => void share()}
        className="w-full"
      >
        {status === "copied" ? "Link copied" : status === "error" ? "Couldn't copy" : "Share"}
      </Button>
      <output className="sr-only" aria-live="polite">
        {status === "copied" ? "Link copied" : status === "error" ? "Couldn't copy the link" : ""}
      </output>
    </>
  );
}

/**
 * Watch and share, side by side with full labels. Hidden where the lot is no longer in a sale.
 * A lot run on ATG is watched while it can still be bid on; after that, Share alone.
 */
export function LotSecondaryActions({
  lotId,
  title,
  shareUrl,
  initialWatching,
  signedIn,
  lotPath,
  watchable = true,
}: Props) {
  const { sections } = useLotPageViewContext().view;
  // The cached page is drawn signed out; the person looking comes from `/api/lots/:id/me`.
  const viewer = useLotPageViewerOptional();
  if (!sections.watchShare) return null;
  return (
    <div className={watchable ? "mt-3 grid grid-cols-2 gap-2" : "mt-3 grid grid-cols-1 gap-2"}>
      {watchable ? (
        <WatchButton
          lotId={lotId}
          initialWatching={viewer ? viewer.watching : initialWatching}
          signedIn={viewer ? viewer.isAuthenticated : signedIn}
          lotPath={lotPath}
        />
      ) : null}
      <ShareButton url={shareUrl} title={title} />
    </div>
  );
}
