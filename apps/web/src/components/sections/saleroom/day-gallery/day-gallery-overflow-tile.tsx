"use client";

import { MediaImage } from "@/components/ui/media-image";
import { FOCUS_RING } from "@/lib/marketing/chrome";
import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";

export type DayGalleryOverflowTileProps = {
  overflowCount: number;
  total: number;
  hasVideos: boolean;
  /** Optional preview image shown blurred beneath the overlay. */
  backgroundSrc?: string | null;
  /** Receives the tile, so focus can come back to it when the viewer opened from the sheet closes. */
  onClick: (tile: HTMLButtonElement) => void;
  /** The tile is pointed at or focused: a chance to fetch what pressing it opens. */
  onIntent?: () => void;
};

export function DayGalleryOverflowTile({
  overflowCount,
  total,
  hasVideos,
  backgroundSrc,
  onClick,
  onIntent,
}: DayGalleryOverflowTileProps) {
  const mediaNoun = hasVideos ? "photos and videos" : "photographs";

  return (
    <Button
      type="button"
      variant="ghost"
      className={cn(
        "group relative aspect-square h-auto w-full overflow-hidden bg-surface-container p-0 in-data-[lax-density=client]:px-0 hover:bg-surface-container",
        FOCUS_RING,
      )}
      aria-label={`View all ${total} auction day ${mediaNoun}`}
      onClick={(event) => onClick(event.currentTarget)}
      onPointerEnter={onIntent}
      onFocus={onIntent}
    >
      {backgroundSrc ? (
        <MediaImage
          src={backgroundSrc}
          // alt: blurred backdrop behind the "+N more" words, inside a named button
          alt=""
          label="More auction day media"
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          className="absolute inset-0 h-full w-full scale-110 object-cover blur-sm"
          aria-hidden
        />
      ) : null}

      <div className="absolute inset-0 flex flex-col items-center justify-center bg-lax-media-scrim px-3 text-center">
        <span className="font-headline text-2xl font-semibold text-lax-on-media">
          +{overflowCount}
        </span>
        <span className="mt-1 font-body text-xs font-medium text-lax-on-media-muted">more</span>
      </div>
    </Button>
  );
}
