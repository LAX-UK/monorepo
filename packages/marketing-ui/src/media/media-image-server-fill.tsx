"use client";

import {
  MediaPlaceholder,
  type MediaPlaceholderProps,
} from "@auction/ui/components/media-placeholder";
import { useImageFailed } from "@auction/ui/hooks/use-image-failed";
import Image from "next/image";

export type MediaImageServerFillProps = {
  src: string;
  alt: string;
  sizes?: string | undefined;
  priority?: boolean | undefined;
  unoptimized?: boolean | undefined;
  /** When given, the picture fades in from this blurred preview. */
  blurDataURL?: string | undefined;
  className?: string | undefined;
  /** What stands in when the picture cannot load; the same props as the missing-picture case. */
  fallback: Pick<MediaPlaceholderProps, "label" | "title" | "tone" | "shape" | "className">;
};

/**
 * The only client part of `MediaImageServer`: the picture itself, so a file that cannot load is
 * swapped for the hatched placeholder instead of the browser's broken-image icon. The frame, the
 * sizing and everything around it stay server-rendered; this fills the frame it is given.
 */
export function MediaImageServerFill({
  src,
  alt,
  sizes,
  priority = false,
  unoptimized = false,
  blurDataURL,
  className,
  fallback,
}: MediaImageServerFillProps) {
  const { failed, ref, onError } = useImageFailed(src);
  if (failed) return <MediaPlaceholder {...fallback} />;
  return (
    <Image
      ref={ref}
      src={src}
      alt={alt}
      fill
      unoptimized={unoptimized}
      priority={priority}
      {...(sizes ? { sizes } : {})}
      {...(blurDataURL ? { placeholder: "blur" as const, blurDataURL } : {})}
      {...(className ? { className } : {})}
      onError={onError}
    />
  );
}
