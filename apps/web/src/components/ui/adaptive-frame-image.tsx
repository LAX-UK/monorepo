"use client";

import { useAdaptiveMediaImageProps } from "@/components/ui/adaptive-media-frame";
import { MediaImage } from "@/components/ui/media-image";
import type { MediaPreview } from "@/lib/media/lot-image-preview";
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
  className?: string;
  imgClassName?: string;
  priority?: boolean;
  /** The stored preview and main colour, drawn under the picture while it loads. */
  preview?: MediaPreview | undefined;
};

/** MediaImage wired to the nearest AdaptiveMediaFrame sampling refs. */
export function AdaptiveFrameImage({
  src,
  alt,
  objectFit,
  sizes,
  label = "Artwork",
  monogram,
  className,
  imgClassName,
  priority,
  preview,
}: Props) {
  const { imgRef, onImageLoad } = useAdaptiveMediaImageProps();

  return (
    <MediaImage
      src={src}
      alt={alt}
      label={label}
      monogram={monogram}
      sizes={sizes}
      className={className}
      imgRef={imgRef}
      onImageLoad={onImageLoad}
      priority={priority}
      {...preview}
      crossOrigin="anonymous"
      imgClassName={cn(objectFit === "contain" ? "object-contain" : "object-cover", imgClassName)}
    />
  );
}
