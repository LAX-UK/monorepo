"use client";

import {
  MediaPlaceholder,
  type MediaPlaceholderProps,
} from "@auction/ui/components/media-placeholder";
import { useImageSrcResolver } from "@auction/ui/lib/image-src-context";
import { cn } from "@auction/ui/lib/utils";
import Image from "next/image";
import { type Ref, useEffect, useState } from "react";
import {
  type MediaSrcResolver,
  isRewrittenMediaSrc,
  mediaSrcResolverFrom,
} from "./default-media-src-resolver.js";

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
  blurDataURL?: string | undefined;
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
  const useBlurPlaceholder = Boolean(blurDataURL) && !priority;
  const intrinsicAspect =
    aspect ??
    (width != null && height != null && width > 0 && height > 0
      ? ([width, height] as const)
      : undefined);
  const hasAspect = intrinsicAspect != null;

  useEffect(() => {
    setStatus(normalizedSrc ? "loading" : "error");
  }, [normalizedSrc]);

  const showPlaceholder = !normalizedSrc || (status !== "loaded" && !useBlurPlaceholder);
  const isCircle = shape === "circle";

  return (
    <div
      className={cn(
        "relative overflow-hidden",
        hasAspect ? "w-full" : "h-full w-full",
        isCircle && "rounded-full",
        className,
      )}
      style={
        hasAspect ? { aspectRatio: `${intrinsicAspect[0]} / ${intrinsicAspect[1]}` } : undefined
      }
    >
      {showPlaceholder ? (
        <MediaPlaceholder
          tone={tone}
          shape={shape}
          loading={Boolean(normalizedSrc && status === "loading")}
          {...(label !== undefined ? { label } : {})}
          {...(monogram !== undefined ? { monogram } : {})}
          {...((placeholderTitle ?? alt) ? { title: placeholderTitle ?? alt } : {})}
          {...(placeholderClassName !== undefined ? { className: placeholderClassName } : {})}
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
          {...(loading && !priority ? { loading } : {})}
          // Next preloads a priority image but leaves the request's own priority at auto; the
          // hint is what moves the largest image ahead of scripts and below-the-fold pictures.
          {...(priority ? { fetchPriority: "high" as const } : {})}
          {...(useBlurPlaceholder && blurDataURL
            ? { placeholder: "blur" as const, blurDataURL }
            : {})}
          {...(crossOrigin ? { crossOrigin } : {})}
          onLoad={() => {
            setStatus("loaded");
            onImageLoad?.();
          }}
          onError={() => setStatus("error")}
          onClick={onClick}
          className={cn(
            "object-cover",
            !useBlurPlaceholder && "lax-image-fade",
            !useBlurPlaceholder && status === "loaded" && "opacity-100",
            onClick && "cursor-pointer",
            imgClassName,
          )}
        />
      ) : null}
    </div>
  );
}
