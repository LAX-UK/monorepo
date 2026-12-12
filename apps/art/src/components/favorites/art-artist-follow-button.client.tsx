"use client";

import { useFavoriteToggle } from "@/components/favorites/use-favorite-toggle.client";
import { useArtPageViewer } from "@/components/viewer/art-page-viewer.client";
import { followArtist, unfollowArtist } from "@/lib/favorites/art-favorites-actions.server";
import type { ArtFavoriteAuth } from "@/lib/favorites/favorite-auth";
import { cn } from "@auction/ui";
import { buttonVariants } from "@auction/ui/lax/button-variants";
import { useEffect } from "react";

export type ArtArtistFollowButtonProps = {
  slug: string;
  name: string;
  initialFollowing: boolean;
  auth: ArtFavoriteAuth;
  /** Followed-artist lists keep the outline treatment once following (Figma 867:15613). */
  followingVariant?: "primary" | "secondary";
  /** Told whenever the following state changes, so a caption beside the button can follow it. */
  onActiveChange?: (active: boolean) => void;
  className?: string;
};

export function ArtArtistFollowButton({
  slug,
  name,
  initialFollowing,
  auth,
  followingVariant = "primary",
  onActiveChange,
  className,
}: ArtArtistFollowButtonProps) {
  const pageViewer = useArtPageViewer();
  const { active, pending, announcement, error, toggle } = useFavoriteToggle({
    initialActive: pageViewer ? pageViewer.followedArtistSlugs.has(slug) : initialFollowing,
    auth: pageViewer?.favoriteAuth ?? auth,
    mutate: (next) => {
      // A page that draws favourites in the browser has nothing for the server to redraw.
      const options = pageViewer ? { revalidate: false } : undefined;
      return next ? followArtist(slug, options) : unfollowArtist(slug, options);
    },
    messages: { on: `Following ${name}.`, off: `Unfollowed ${name}.` },
  });

  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);

  return (
    <>
      <button
        className={cn(
          buttonVariants({ variant: active ? followingVariant : "secondary", size: "lg" }),
          cn("min-w-32", className),
        )}
        type="button"
        aria-pressed={active}
        aria-busy={pending || undefined}
        data-testid="art-artist-follow"
        onClick={() => {
          if (!pending) toggle(!active);
        }}
      >
        {active ? "Following" : "Follow"}
        <span className="sr-only"> {name}</span>
      </button>
      <output className="sr-only" aria-live="polite">
        {announcement}
      </output>
      {error ? (
        <p className="mt-2 text-sm text-error" aria-hidden>
          {error}
        </p>
      ) : null}
    </>
  );
}
