"use client";

import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
import { useImageFailed } from "@auction/ui/hooks/use-image-failed";
import { cn } from "../lib/cn.js";

/**
 * A picture inside a staff frame, with one rule for when there is nothing to show: no picture, or
 * one that cannot load (including one that failed before the page hydrated), draws the shared
 * hatch with no label, never an icon, an empty box or the browser's broken-image glyph. The
 * placeholder has no label because staff frames are thumbnails and panels, not display frames;
 * `title` is what assistive tech hears.
 *
 * The frame is the one place that carries the box (size, radius, hairline, fill), so a loaded
 * picture and its placeholder always share it. Every staff picture is built on this.
 */
export function StaffPicture({
  src,
  alt,
  title,
  missingName,
  decorative = false,
  loading = "lazy",
  className,
  imgClassName,
  missingClassName,
  width,
  height,
}: {
  src: string | null | undefined;
  /** For the picture itself; empty when the surrounding text already names it. */
  alt: string;
  /** What the placeholder is read as, "<title> placeholder"; defaults to `alt`. */
  title?: string;
  /**
   * The state staff need to hear when there is nothing to show, read exactly as given ("No
   * picture yet"). Wins over `title`.
   */
  missingName?: string;
  /** Hide the placeholder from assistive tech: the row or card beside it already names the record. */
  decorative?: boolean;
  /** `eager` for the one main picture of a panel or viewer; `lazy` (default) for rows and tiles. */
  loading?: "lazy" | "eager";
  /** The frame: size, radius, border and fill. */
  className?: string;
  /** The picture inside the frame; it fills it. */
  imgClassName?: string;
  /** Extra frame classes while the placeholder shows, for a frame that has no height without a picture. */
  missingClassName?: string;
  width?: number;
  height?: number;
}) {
  const { failed, ref, onError } = useImageFailed(src);
  const missing = !src || failed;
  return (
    <span className={cn("relative block overflow-hidden", className, missing && missingClassName)}>
      {missing ? (
        <MediaPlaceholder
          title={title ?? alt}
          decorative={decorative}
          {...(missingName ? { accessibleName: missingName } : {})}
        />
      ) : (
        <img
          ref={ref}
          src={src}
          alt={alt}
          loading={loading}
          width={width}
          height={height}
          onError={onError}
          className={cn("size-full", imgClassName)}
        />
      )}
    </span>
  );
}

/**
 * The staff hatch for a bespoke frame (a crop preview, a focal editor) that draws its own `<img>`
 * and so cannot use `StaffPicture`. Same placeholder, same rule: no label, never an icon.
 * `accessibleName` is read as given; omit it when the surrounding text already names the frame.
 */
export function StaffPicturePlaceholder({ accessibleName }: { accessibleName?: string }) {
  return accessibleName ? (
    <MediaPlaceholder accessibleName={accessibleName} />
  ) : (
    <MediaPlaceholder decorative />
  );
}

export { useImageFailed };
