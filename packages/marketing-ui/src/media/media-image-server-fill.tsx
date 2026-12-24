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
      {...(className ? { className } : {})}
      // The load mark that ends a lazy picture's wait (`lax-image-fade`, image-fade.css) is put on
      // the element itself, not kept in state: this island is on Home, which may not ship more
      // script, and the class string never changes, so a render does not remove it. The frame's
      // preview or plate is taken off by image-fade.css once the fade ends, with no script here.
      onLoad={(event) => event.currentTarget.classList.add("opacity-100")}
      onError={onError}
    />
  );
}
