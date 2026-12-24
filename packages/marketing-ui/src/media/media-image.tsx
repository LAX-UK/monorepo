"use client";

import {
  MediaPlaceholder,
  type MediaPlaceholderProps,
} from "@auction/ui/components/media-placeholder";
import { useImageSrcResolver } from "@auction/ui/lib/image-src-context";
import { cn } from "@auction/ui/lib/utils";
import Image from "next/image";
import { type Ref, useEffect, useRef, useState } from "react";
import {
  type MediaSrcResolver,
  isRewrittenMediaSrc,
  mediaSrcResolverFrom,
} from "./default-media-src-resolver.js";
import { previewLayerStyle } from "./media-preview-layer.js";

/**
 * The host's stored-URL rules, for the page title's picture. It is read through this module on
 * purpose: the context module then has one importer and the bundler folds it into this one. If
 * the title imported the context itself, it would be a separate module in every route that shows
 * a media image, and those routes would grow for a title they do not draw.
 */
export function useMediaSrcResolver() {
  return useImageSrcResolver();
}

export type MediaImageProps = {
  src: string | null | undefined;
  alt: string;
  label?: string | undefined;
  /** Initials for an artist without a portrait; shown instead of `label`. */
  monogram?: string | undefined;
  /** The work's title for the placeholder mat; defaults to `alt`. */
  placeholderTitle?: string | undefined;
  tone?: MediaPlaceholderProps["tone"] | undefined;
  aspect?: MediaPlaceholderProps["aspect"] | undefined;
  shape?: MediaPlaceholderProps["shape"] | undefined;
  sizes?: string | undefined;
  className?: string | undefined;
  imgClassName?: string | undefined;
  priority?: boolean | undefined;
  /** `eager` loads the picture now without making it the page's priority image. */
  loading?: "eager" | "lazy" | undefined;
  onClick?: (() => void) | undefined;
  placeholderClassName?: string | undefined;
  imgRef?: Ref<HTMLImageElement>;
  onImageLoad?: (() => void) | undefined;
  crossOrigin?: "anonymous";
  /** The stored preview, drawn as a plain background under the picture while it loads. */
  blurDataURL?: string | undefined;
  /** The picture's main colour as `#rrggbb`, drawn when there is no preview. */
  plate?: string | undefined;
  width?: number | undefined;
  height?: number | undefined;
  resolveSrc?: MediaSrcResolver | undefined;
};

export function MediaImage({
  src,
  alt,
  label,
  monogram,
  placeholderTitle,
  tone = "auto",
  aspect,
  shape = "rect",
  sizes,
  className,
  imgClassName,
  priority = false,
  loading,
  onClick,
  placeholderClassName,
  imgRef,
  onImageLoad,
  crossOrigin,
  blurDataURL,
  plate,
  width,
  height,
  resolveSrc,
}: MediaImageProps) {
  const hostResolver = useImageSrcResolver();
  const resolve = resolveSrc ?? mediaSrcResolverFrom(hostResolver);
  const normalizedSrc = resolve(src);
  const [status, setStatus] = useState<"loading" | "loaded" | "error">(
    normalizedSrc ? "loading" : "error",
  );
  const intrinsicAspect =
    aspect ?? (width && height && width > 0 && height > 0 ? ([width, height] as const) : undefined);

  // The frame's preview stays until a fading picture is opaque, then goes (see `layer` below).
  const [settled, setSettled] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setStatus(normalizedSrc ? "loading" : "error");
  }, [normalizedSrc]);

  useEffect(() => {
    if (status !== "loaded") return setSettled(false);
    const image = frameRef.current?.querySelector("img");
    const fading = image?.getAnimations?.().some((animation) => "transitionProperty" in animation);
    if (!fading) setSettled(true);
  }, [status]);

  const failed = !normalizedSrc || status === "error";
  // A missing or failed picture always shows the hatch, never the preview or the plate; the
  // priority picture has neither. Once the picture has loaded (and its fade, if it has one, has
  // ended: it is not opaque before) the layer goes too, so it cannot show through a transparent
  // PNG/WebP or the letterbox of an object-contain picture.
  const layer =
    failed || priority || (status === "loaded" && settled)
      ? undefined
      : previewLayerStyle(blurDataURL, plate);
  const showPlaceholder = failed || (status !== "loaded" && !layer);

  return (
    <div
      ref={frameRef}
      className={cn(
        "relative overflow-hidden bg-cover bg-center bg-no-repeat",
        intrinsicAspect ? "w-full" : "h-full w-full",
        shape === "circle" && "rounded-full",
        className,
      )}
      style={{
        aspectRatio: intrinsicAspect && `${intrinsicAspect[0]} / ${intrinsicAspect[1]}`,
        ...layer,
      }}
    >
      {showPlaceholder ? (
        <MediaPlaceholder
          tone={tone}
          shape={shape}
          loading={!failed && status === "loading"}
          label={label}
          monogram={monogram}
          title={placeholderTitle ?? alt}
          className={placeholderClassName}
        />
      ) : null}
      {normalizedSrc && status !== "error" ? (
        <Image
          ref={imgRef}
          src={normalizedSrc}
          alt={alt}
          fill
          unoptimized={isRewrittenMediaSrc(src, normalizedSrc)}
          sizes={sizes}
          priority={priority}
          // Next preloads a priority image but leaves the request's own priority at auto; the
          // hint is what moves the largest image ahead of scripts and below-the-fold pictures.
          {...(priority ? { fetchPriority: "high" as const } : loading ? { loading } : {})}
          crossOrigin={crossOrigin}
          onLoad={() => {
            setStatus("loaded");
            onImageLoad?.();
          }}
          onError={() => setStatus("error")}
          onTransitionEnd={(event) => event.propertyName === "opacity" && setSettled(true)}
          onTransitionCancel={(event) => event.propertyName === "opacity" && setSettled(true)}
          onClick={onClick}
          className={cn(
            "object-cover lax-image-fade",
            status === "loaded" && "opacity-100",
            onClick && "cursor-pointer",
            imgClassName,
          )}
        />
      ) : null}
    </div>
  );
}
