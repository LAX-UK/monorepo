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
 * Once the picture is visible the frame's preview or plate is of no use and would show through a
 * transparent PNG/WebP or an `object-contain` letterbox, so it is cleared from the frame. A fading
 * picture keeps it until the fade ends (the picture is not opaque before that); one that has no
 * fade (eager, reduced motion on staff) clears it at once.
 */
function dropLayerAfterFade(image: HTMLImageElement) {
  const frame = image.parentElement;
  if (!frame) return;
  const clear = () => {
    frame.style.backgroundImage = "";
    frame.style.backgroundColor = "";
  };
  const fading = image.getAnimations?.().filter((animation) => "transitionProperty" in animation);
  if (!fading?.length) return clear();
  const done = () => {
    image.removeEventListener("transitionend", done);
    image.removeEventListener("transitioncancel", done);
    clear();
  };
  image.addEventListener("transitionend", done);
  image.addEventListener("transitioncancel", done);
}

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
      // script, and the class string never changes, so a render does not remove it.
      onLoad={(event) => {
        const image = event.currentTarget;
        image.classList.add("opacity-100");
        dropLayerAfterFade(image);
      }}
      onError={onError}
    />
  );
}
