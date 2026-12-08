"use client";

import { useBrokenImageRef, useImageFailed } from "@auction/ui/hooks/use-image-failed";
import { cn } from "@auction/ui/lib/utils";
import { type CSSProperties, type ImgHTMLAttributes, Suspense, lazy, useState } from "react";

/**
 * The hatch is drawn only for a picture that failed, which is rare, so its code stays out of the
 * pages that merely use `ResponsiveImg` until then.
 */
const MediaPlaceholder = lazy(() =>
  import("@auction/ui/components/media-placeholder").then((module) => ({
    default: module.MediaPlaceholder,
  })),
);

/** What a picture that cannot load becomes: the hatched placeholder, or nothing at all. */
export type ResponsiveImgFailure = "placeholder" | "hide";

export type ResponsiveImgProps = Omit<
  ImgHTMLAttributes<HTMLImageElement>,
  "src" | "srcSet" | "alt" | "onError"
> & {
  src: string;
  /** Empty for a picture the surrounding text already names. */
  alt: string;
  /** The resized files to choose from (see `nextImageSrcSet`); empty means the original only. */
  srcSet?: string | undefined;
  /** Called once, with the address, when the resized files were refused and the original took over. */
  onFallback?: ((src: string) => void) | undefined;
  /** Called once when the picture cannot be loaded at all, resized or original. */
  onError?: (() => void) | undefined;
  /**
   * What takes the picture's place when it cannot load, so the browser's broken-image icon never
   * shows. `placeholder` draws the hatch in the same box (the picture's own `className`, `style`,
   * `id` and `data-*`); use it where the surface shows the hatch with no picture. `hide` draws
   * nothing, for a surface that stands on its plain background without one. Defaults to
   * `placeholder`, or to `hide` when the caller passes `onError` and so decides what happens next.
   */
  whenFailed?: ResponsiveImgFailure | undefined;
};

/** What a stand-in box keeps from the picture it replaces. */
function frameAttributes(
  rest: Record<string, unknown>,
  width: unknown,
  height: unknown,
): Record<string, unknown> & { style?: CSSProperties } {
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rest)) {
    if (key === "id" || key.startsWith("data-")) kept[key] = value;
  }
  const style: CSSProperties = {
    ...(typeof width === "number" && typeof height === "number" && width > 0 && height > 0
      ? { aspectRatio: `${width} / ${height}` }
      : {}),
    ...(rest.style as CSSProperties | undefined),
  };
  return { ...kept, style };
}

/**
 * A plain `<img>` that names resized files. If the image route refuses them (a host it does not
 * know, a picture it cannot read), it falls back once to the original address before reporting
 * the error, so a resize problem can never cost a picture its place. A picture that cannot load
 * at all, including one that failed before the page hydrated, is replaced per `whenFailed`.
 */
export function ResponsiveImg({
  src,
  alt,
  srcSet,
  sizes,
  onError,
  onFallback,
  whenFailed,
  className,
  ...rest
}: ResponsiveImgProps) {
  // The retry belongs to the address: a new `src` starts again from the resized files.
  const [originalFor, setOriginalFor] = useState<string | null>(null);
  const { failed, onError: markFailed } = useImageFailed(src);
  const resized = originalFor !== src && srcSet ? srcSet : undefined;
  const handleBroken = () => {
    if (resized) {
      setOriginalFor(src);
      onFallback?.(src);
      return;
    }
    markFailed();
    onError?.();
  };
  const ref = useBrokenImageRef(handleBroken);

  if (failed) {
    const mode = whenFailed ?? (onError ? "hide" : "placeholder");
    if (mode === "hide") return null;
    return (
      <span
        {...frameAttributes(rest, rest.width, rest.height)}
        className={cn(
          "relative block overflow-hidden bg-surface-container dark:bg-surface-container-low",
          className,
        )}
      >
        <Suspense fallback={null}>
          <MediaPlaceholder fill decorative={alt === ""} title={alt} />
        </Suspense>
      </span>
    );
  }
  return (
    <img
      {...rest}
      ref={ref}
      src={src}
      alt={alt}
      srcSet={resized}
      sizes={resized ? sizes : undefined}
      className={className}
      onError={handleBroken}
    />
  );
}
