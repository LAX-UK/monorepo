"use client";

import { useImageFailed } from "@auction/ui/hooks/use-image-failed";
import { useImageSrcResolver } from "@auction/ui/lib/image-src-context";
import { cn } from "@auction/ui/lib/utils";
import Image from "next/image";
import { type ReactNode, useState } from "react";
import { isRewrittenMediaSrc, mediaSrcResolverFrom } from "../media/default-media-src-resolver.js";

export type TitlePictureProps = {
  src: string;
  alt: string;
  /** `cover` fills the frame (photo look); `contain` shows the whole object (object look). */
  fit: "cover" | "contain";
  /** Set when the picture is the page's largest first-screen element. */
  priority?: boolean | undefined;
  sizes: string;
  /** The frame the picture fills. */
  className: string;
  /** Drawn over the picture inside the frame (the photo look's scrim). */
  overlay?: ReactNode;
  /** Drawn after the frame (the credit line). Dropped with the picture. */
  credit?: ReactNode;
  /** The app's hero signal. Registered only while the picture is on screen. */
  signal?: ReactNode;
};

/**
 * The only client part of the page title: the picture. A picture that is missing after the host's
 * address rules, or that cannot load, renders a hidden marker instead of anything visible, never
 * the browser's broken-image icon and never a hatched frame. The band reads the marker through
 * CSS (`has-[[data-title-picture-failed]]`) and becomes the plain title. The hero signal, the
 * scrim and the credit are rendered here so they go with the picture: a header must not stay
 * transparent over a white page.
 *
 * The picture comes from the server HTML. A first-screen picture (`priority`) is never held back;
 * any other fades in over the band's dominant colour through the kit's image fade.
 */
export function TitlePicture({
  src,
  alt,
  fit,
  priority = false,
  sizes,
  className,
  overlay,
  credit,
  signal,
}: TitlePictureProps) {
  const resolved = mediaSrcResolverFrom(useImageSrcResolver())(src);
  const { failed, ref, onError } = useImageFailed(resolved);
  const [loaded, setLoaded] = useState(false);

  if (!resolved || failed) return <span hidden data-title-picture-failed="" />;

  return (
    <>
      {signal}
      <div data-title-picture={fit} className={className}>
        <Image
          ref={ref}
          src={resolved}
          alt={alt}
          fill
          sizes={sizes}
          priority={priority}
          unoptimized={isRewrittenMediaSrc(src, resolved)}
          {...(priority ? { fetchPriority: "high" as const } : {})}
          onLoad={() => setLoaded(true)}
          onError={onError}
          className={cn(
            fit === "cover" ? "object-cover" : "object-contain",
            "lax-image-fade",
            loaded && "opacity-100",
          )}
        />
        {overlay}
      </div>
      {credit}
    </>
  );
}
