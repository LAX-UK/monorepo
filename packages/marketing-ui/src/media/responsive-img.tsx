"use client";

import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
import { useBrokenImageRef, useImageFailed } from "@auction/ui/hooks/use-image-failed";
import { type ImgHTMLAttributes, useState } from "react";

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
   * shows. `placeholder` draws the hatch in the same box (the picture's own `className`); use it
   * where the surface shows the hatch with no picture. `hide` draws nothing, for a surface that
   * stands on its plain background without one. Defaults to `placeholder`, or to `hide` when the
   * caller passes `onError` and so decides what happens next.
   */
  whenFailed?: ResponsiveImgFailure | undefined;
};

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
  const [original, setOriginal] = useState(false);
  const { failed, onError: markFailed } = useImageFailed(src);
  const resized = !original && srcSet ? srcSet : undefined;
  const handleBroken = () => {
    if (resized) {
      setOriginal(true);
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
    return <MediaPlaceholder fill={false} title={alt} {...(className ? { className } : {})} />;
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
