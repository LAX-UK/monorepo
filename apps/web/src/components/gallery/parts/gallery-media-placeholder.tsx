"use client";

import { MediaPlaceholder, type MediaPlaceholderProps } from "@/components/ui/media-placeholder";
import { cn } from "@auction/ui/lib/utils";

export const GALLERY_MEDIA_PLACEHOLDER_LABEL = "Lot artwork";

type Props = {
  variant: "inline" | "lightbox";
  /** What is loading; the lot gallery's "Lot artwork" by default. */
  label?: string;
  loading?: boolean;
  className?: string;
  fill?: MediaPlaceholderProps["fill"];
};

/** Branded placeholder for gallery surfaces (hero, thumbs, lightbox). */
export function GalleryMediaPlaceholder({
  variant,
  label = GALLERY_MEDIA_PLACEHOLDER_LABEL,
  loading = false,
  className,
  fill,
}: Props) {
  return (
    <MediaPlaceholder
      label={label}
      tone={variant === "lightbox" ? "dark" : "auto"}
      loading={loading}
      {...(fill !== undefined ? { fill } : {})}
      className={cn(className)}
    />
  );
}
