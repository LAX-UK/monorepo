"use client";

import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
import { useImageFailed } from "@auction/ui/hooks/use-image-failed";

/**
 * The work's image, or the established hatched placeholder when there is none or it cannot load. Both are hidden from
 * assistive technology because the title is always printed beside them.
 */
export function WorkThumbnail({
  src,
  className,
}: {
  src: string | null;
  className: string;
}) {
  const { failed, ref, onError } = useImageFailed(src);
  return src && !failed ? (
    <img
      ref={ref}
      src={src}
      alt=""
      loading="lazy"
      onError={onError}
      className={`${className} rounded-lg object-cover`}
    />
  ) : (
    <span aria-hidden="true" className={`${className} relative block overflow-hidden rounded-lg`}>
      <MediaPlaceholder fill />
    </span>
  );
}
