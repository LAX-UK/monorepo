"use client";

import { AdaptiveFrameImage } from "@/components/ui/adaptive-frame-image";
import {
  AdaptiveMediaFrame,
  AdaptiveMediaFrameContainer,
} from "@/components/ui/adaptive-media-frame";
import { ARTIST_PORTRAIT_SLOTS } from "@/lib/media/overlay-slot-presets";
import { cn } from "@auction/ui/lib/utils";

type Props = {
  src: string | null | undefined;
  alt: string;
  /** Names the hatch when there is no monogram. */
  label?: string;
  /** Initials shown over the hatch when there is no portrait or it fails; people and brands alike. */
  monogram?: string;
  /** `hide` removes a failed portrait so a parent can collapse its slot; cards keep the default. */
  whenFailed?: "placeholder" | "hide";
  sizes: string;
  imgClassName?: string;
};

/** Portrait media with adaptive overlay tone for on-image follow hearts.
 *  Must fill a `relative` + sized parent (e.g. `aspect-[4/5]` on artist cards). */
export function ArtistPortraitFrame({
  src,
  alt,
  label,
  monogram,
  whenFailed,
  sizes,
  imgClassName,
}: Props) {
  return (
    <AdaptiveMediaFrame
      src={src}
      objectFit="cover"
      slots={ARTIST_PORTRAIT_SLOTS}
      className="absolute inset-0"
    >
      <AdaptiveMediaFrameContainer className="absolute inset-0">
        <AdaptiveFrameImage
          src={src}
          alt={alt}
          {...(label ? { label } : {})}
          {...(monogram ? { monogram } : {})}
          {...(whenFailed ? { whenFailed } : {})}
          objectFit="cover"
          sizes={sizes}
          className="size-full"
          imgClassName={cn("size-full object-cover", imgClassName)}
        />
      </AdaptiveMediaFrameContainer>
    </AdaptiveMediaFrame>
  );
}
