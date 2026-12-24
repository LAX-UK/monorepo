"use client";

import { previewLayerStyle } from "@auction/marketing-ui/media/media-preview-layer";
import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
import { useImageFailed } from "@auction/ui/hooks/use-image-failed";
import { type RefCallback, useCallback, useState } from "react";

/**
 * The work's image, or the established hatched placeholder when there is none or it cannot load. Both are hidden from
 * assistive technology because the title is always printed beside them.
 *
 * While the picture loads, its frame shows the stored preview, else a plate in its main colour
 * (the same layer the other products draw, `previewLayerStyle`); a picture with neither loads as
 * before. A failed picture always shows the hatch.
 */
export function WorkThumbnail({
  src,
  className,
  blurDataURL,
  plate,
}: {
  src: string | null;
  className: string;
  /** The stored preview from the portfolio contract (`imageBlur`). */
  blurDataURL?: string | undefined;
  /** The picture's main colour as `#rrggbb` (`imagePlate`). */
  plate?: string | undefined;
}) {
  const { failed, ref: brokenRef, onError } = useImageFailed(src);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const loaded = loadedSrc === src;
  // A picture that finished loading before hydration fires no load event for React to see.
  const ref: RefCallback<HTMLImageElement> = useCallback(
    (img) => {
      brokenRef(img);
      if (img?.complete && img.naturalWidth > 0) setLoadedSrc(src);
    },
    [brokenRef, src],
  );

  if (!src || failed) {
    return (
      <span aria-hidden="true" className={`${className} relative block overflow-hidden rounded-lg`}>
        <MediaPlaceholder fill />
      </span>
    );
  }

  const layer = previewLayerStyle(blurDataURL, plate);
  if (!layer) {
    return (
      <img
        ref={brokenRef}
        src={src}
        alt=""
        loading="lazy"
        onError={onError}
        className={`${className} rounded-lg object-cover`}
      />
    );
  }
  return (
    <span className={`${className} lax-frame block rounded-lg`} style={layer}>
      <img
        ref={ref}
        src={src}
        alt=""
        loading="lazy"
        onLoad={() => setLoadedSrc(src)}
        onError={onError}
        className={`lax-image-fade size-full object-cover${loaded ? " opacity-100" : ""}`}
      />
    </span>
  );
}
