"use client";

import { useAdaptiveMediaImageProps } from "@/components/ui/adaptive-media-frame";
import { MediaImage } from "@/components/ui/media-image";
import type { ObjectFitMode } from "@/lib/media/overlay-tone-types";
import { cn } from "@auction/ui/lib/utils";

type Props = {
  src: string | null | undefined;
  alt: string;
  objectFit: ObjectFitMode;
  sizes?: string;
  label?: string;
  /** Initials for an artist without a portrait; replaces `label`. */
  monogram?: string;
  /** `hide` leaves nothing in the frame when the picture fails, instead of the placeholder. */
  whenFailed?: "placeholder" | "hide";
  className?: string;
  imgClassName?: string;
  priority?: boolean;
};

/** MediaImage wired to the nearest AdaptiveMediaFrame sampling refs. */
export function AdaptiveFrameImage({
  src,
  alt,
  objectFit,
  sizes,
  label = "Artwork",
  monogram,
  whenFailed,
  className,
  imgClassName,
  priority = false,
}: Props) {
  const { imgRef, onImageLoad } = useAdaptiveMediaImageProps();

  return (
    <MediaImage
      src={src}
      alt={alt}
      label={label}
      {...(monogram ? { monogram } : {})}
      {...(whenFailed ? { whenFailed } : {})}
      sizes={sizes}
      className={className}
      imgRef={imgRef}
      onImageLoad={onImageLoad}
      priority={priority}
      crossOrigin="anonymous"
      imgClassName={cn(objectFit === "contain" ? "object-contain" : "object-cover", imgClassName)}
    />
  );
}
