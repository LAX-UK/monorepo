"use client";

import { useWatchlistToggle } from "@/lib/watchlist/use-watchlist-toggle";
import { Button } from "@auction/ui/lax/button";
import { Heart, Loader2 } from "lucide-react";

type Props = {
  lotId: string;
  lotTitle: string;
  initialWatching: boolean;
  loginNextPath: string;
};

export function RecommendationWatchlistButton({
  lotId,
  lotTitle,
  initialWatching,
  loginNextPath,
}: Props) {
  const { watching, busy, error, announce, toggle } = useWatchlistToggle({
    lotId,
    initialWatching,
    isAuthenticated: true,
    loginNextPath,
  });
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="lg"
        disabled={busy}
        onClick={() => void toggle()}
        aria-pressed={watching}
        className="w-full"
      >
        {busy ? (
          <Loader2 className="animate-spin" aria-hidden />
        ) : (
          <Heart className={watching ? "fill-secondary text-secondary" : ""} aria-hidden />
        )}
        {/* The name is the visible word plus the lot ("Watch {lot}"), so it holds the label a
            voice-control user reads (WCAG 2.5.3); aria-pressed carries the state. */}
        {busy ? "Updating…" : watching ? "Watching" : "Watch"}
        <span className="sr-only"> {lotTitle}</span>
      </Button>
      <output className="sr-only" aria-live="polite">
        {error ?? announce ?? ""}
      </output>
    </>
  );
}
