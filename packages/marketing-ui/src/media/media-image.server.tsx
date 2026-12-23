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
  blurDataURL?: string | undefined;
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
  width,
  height,
  resolveSrc = defaultMediaSrcResolver,
}: MediaImageServerProps) {
  const normalizedSrc = resolveSrc(src);
  const useBlurPlaceholder = Boolean(blurDataURL) && !priority;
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
        "relative overflow-hidden",
        hasAspect ? "w-full" : "h-full w-full",
        isCircle && "rounded-full",
        className,
      )}
      style={
        hasAspect ? { aspectRatio: `${intrinsicAspect[0]} / ${intrinsicAspect[1]}` } : undefined
      }
    >
      <MediaImageServerFill
        src={normalizedSrc}
        alt={alt}
        unoptimized={isRewrittenMediaSrc(src, normalizedSrc)}
        sizes={sizes}
        priority={priority}
        blurDataURL={useBlurPlaceholder ? blurDataURL : undefined}
        className={cn("object-cover", imgClassName)}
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
