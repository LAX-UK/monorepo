"use client";

import { MarketingCardMedia, marketingArtistInitials } from "@auction/marketing-ui";
import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
import { useImageFailed } from "@auction/ui/hooks/use-image-failed";

/** The initials on the established hatch at avatar size, never a giant tile. */
export function SpotlightInitials({ name }: { name: string }) {
  return (
    <div className="relative size-24 shrink-0">
      <MediaPlaceholder fill shape="circle" monogram={marketingArtistInitials(name)} decorative />
    </div>
  );
}

/** The portrait; one that fails to load becomes the same initials as a missing one. */
export function SpotlightPortrait({ name, src }: { name: string; src: string }) {
  const { failed, ref, onError } = useImageFailed(src);
  if (failed) return <SpotlightInitials name={name} />;
  return (
    <MarketingCardMedia className="aspect-square bg-surface-container-low">
      <img
        ref={ref}
        onError={onError}
        src={src}
        alt=""
        loading="lazy"
        className="absolute inset-0 size-full object-cover"
      />
    </MarketingCardMedia>
  );
}
