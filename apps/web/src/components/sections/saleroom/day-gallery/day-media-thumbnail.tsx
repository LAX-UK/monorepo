"use client";

import { MediaImage } from "@/components/ui/media-image";
import { FOCUS_RING } from "@/lib/marketing/chrome";
import type { SaleDayMedia } from "@auction/types";
import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";
import { PlayCircleIcon } from "lucide-react";

export type DayMediaThumbnailVariant = "inline" | "sheet";

export type DayMediaThumbnailProps = {
  item: SaleDayMedia;
  index: number;
  total: number;
  saleTitle: string;
  variant?: DayMediaThumbnailVariant;
  /** Pointer or focus arrives: a chance to fetch what opening will need. */
  onIntent?: () => void;
  /**
   * Receives the thumbnail's picture, which the viewer grows from, and its button, which focus
   * returns to.
   */
  onClick: (picture: HTMLElement | null, opener: HTMLElement) => void;
};

function thumbnailLabel(
  item: SaleDayMedia,
  index: number,
  total: number,
  saleTitle: string,
): string {
  const position = `${index + 1} of ${total}`;
  if (item.mediaType === "video") {
    return `Play video ${position}${item.caption ? `: ${item.caption}` : ""}`;
  }

  const alt =
    item.mediaType === "image"
      ? (item.alt ?? item.caption ?? `Auction day photo ${index + 1}`)
      : "";
  return `Open photo ${position}: ${alt || `${saleTitle} — auction day photo ${index + 1}`}`;
}

export function DayMediaThumbnail({
  item,
  index,
  total,
  saleTitle,
  variant = "inline",
  onIntent,
  onClick,
}: DayMediaThumbnailProps) {
  const isVideo = item.mediaType === "video";
  const isSheet = variant === "sheet";
  const imageSizes = isSheet ? "120px" : "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw";

  return (
    <Button
      type="button"
      variant="ghost"
      className={cn(
        // lax-card: the kit's card hover (packages/ui/src/lax/hover-press.css) zooms the photo.
        "lax-card group relative h-auto w-full overflow-hidden bg-surface-container-low p-0 in-data-[lax-density=client]:px-0 hover:bg-surface-container-low",
        isSheet ? "" : "",
        FOCUS_RING,
      )}
      aria-label={thumbnailLabel(item, index, total, saleTitle)}
      onClick={(event) => onClick(event.currentTarget.querySelector("img"), event.currentTarget)}
      {...(onIntent ? { onPointerEnter: onIntent, onFocus: onIntent, onTouchStart: onIntent } : {})}
    >
      <div className="aspect-square w-full overflow-hidden">
        {isVideo ? (
          item.posterSrc ? (
            <MediaImage
              src={item.posterSrc}
              alt={item.caption ?? `Auction day video ${index + 1}`}
              label="Video thumbnail"
              sizes={imageSizes}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-surface-container">
              <PlayCircleIcon className="size-12 text-on-surface-variant/60" aria-hidden />
            </div>
          )
        ) : (
          <MediaImage
            src={item.src}
            alt={item.alt ?? `${saleTitle} — auction day photo ${index + 1}`}
            label="Auction day photo"
            sizes={imageSizes}
            // The photo's box zooms, so the image inside keeps its own load fade.
            className={cn("h-full w-full object-cover", !isSheet && "lax-card-zoom")}
            {...(item.width ? { width: item.width } : {})}
            {...(item.height ? { height: item.height } : {})}
            {...(item.blurDataURL ? { blurDataURL: item.blurDataURL } : {})}
          />
        )}
      </div>

      {isVideo ? (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          aria-hidden="true"
        >
          <div
            className={cn(
              "rounded-full bg-black/55 backdrop-blur-sm transition-transform motion-safe:group-hover:scale-110",
              isSheet ? "p-2" : "p-3",
            )}
          >
            <PlayCircleIcon className={cn("text-white", isSheet ? "size-6" : "size-8")} />
          </div>
        </div>
      ) : null}

      {!isSheet && item.caption ? (
        <p
          className="px-2 pb-2 pt-1.5 font-body text-xs leading-snug text-on-surface-variant"
          aria-hidden="true"
        >
          {item.caption}
        </p>
      ) : null}
    </Button>
  );
}
