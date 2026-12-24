import {
  MediaPlaceholder,
  type MediaPlaceholderProps,
} from "@auction/ui/components/media-placeholder";
import { cn } from "@auction/ui/lib/utils";
import {
  type MediaSrcResolver,
  defaultMediaSrcResolver,
  isRewrittenMediaSrc,
} from "./default-media-src-resolver.js";
import { MediaImageServerFill } from "./media-image-server-fill.js";
import { previewLayerStyle } from "./media-preview-layer.js";

export type MediaImageServerProps = {
  src: string | null | undefined;
  alt: string;
  label?: string | undefined;
  /** The work's title for the placeholder mat; defaults to `alt`. */
  placeholderTitle?: string | undefined;
  tone?: MediaPlaceholderProps["tone"] | undefined;
  aspect?: MediaPlaceholderProps["aspect"] | undefined;
  shape?: MediaPlaceholderProps["shape"] | undefined;
  sizes?: string | undefined;
  className?: string | undefined;
  imgClassName?: string | undefined;
  priority?: boolean | undefined;
  placeholderClassName?: string | undefined;
  /** The stored preview, drawn as a plain background under the picture while it loads. */
  blurDataURL?: string | undefined;
  /** The picture's main colour as `#rrggbb`, drawn when there is no preview. */
  plate?: string | undefined;
  width?: number | undefined;
  height?: number | undefined;
  resolveSrc?: MediaSrcResolver | undefined;
};

/**
 * Server-rendered catalogue image: the frame is rendered on the server. Only the picture is a
 * small client island, so a file that cannot load shows the hatched placeholder, the same as a
 * missing one, instead of the browser's broken-image icon.
 */
export function MediaImageServer({
  src,
  alt,
  label,
  placeholderTitle,
  tone = "auto",
  aspect,
  shape = "rect",
  sizes,
  className,
  imgClassName,
  priority = false,
  placeholderClassName,
  blurDataURL,
  plate,
  width,
  height,
  resolveSrc = defaultMediaSrcResolver,
}: MediaImageServerProps) {
  const normalizedSrc = resolveSrc(src);
  const layer = priority ? undefined : previewLayerStyle(blurDataURL, plate);
  const intrinsicAspect =
    aspect ??
    (width != null && height != null && width > 0 && height > 0
      ? ([width, height] as const)
      : undefined);
  const hasAspect = intrinsicAspect != null;
  const isCircle = shape === "circle";

  if (!normalizedSrc) {
    return (
      <MediaPlaceholder
        tone={tone}
        shape={shape}
        {...(label !== undefined ? { label } : {})}
        {...((placeholderTitle ?? alt) ? { title: placeholderTitle ?? alt } : {})}
        {...(placeholderClassName !== undefined ? { className: placeholderClassName } : {})}
      />
    );
  }

  return (
    <div
      className={cn(
        "relative overflow-hidden bg-cover bg-center bg-no-repeat",
        hasAspect ? "w-full" : "h-full w-full",
        isCircle && "rounded-full",
        className,
      )}
      style={{
        ...(hasAspect ? { aspectRatio: `${intrinsicAspect[0]} / ${intrinsicAspect[1]}` } : {}),
        ...layer,
      }}
    >
      <MediaImageServerFill
        src={normalizedSrc}
        alt={alt}
        unoptimized={isRewrittenMediaSrc(src, normalizedSrc)}
        sizes={sizes}
        priority={priority}
        className={cn("object-cover lax-image-fade", imgClassName)}
        fallback={{
          tone,
          shape,
          ...(label !== undefined ? { label } : {}),
          ...((placeholderTitle ?? alt) ? { title: placeholderTitle ?? alt } : {}),
          ...(placeholderClassName !== undefined ? { className: placeholderClassName } : {}),
        }}
      />
    </div>
  );
}
