"use client";

import { pagePictureWithin, pictureFor } from "@/components/artwork-viewer/page-picture";
import { usePageViewer } from "@/components/artwork-viewer/use-page-viewer";
import { viewerIntent } from "@/components/artwork-viewer/viewer-intent";
import { type LotMediaLayout, lotMediaPlan } from "@/lib/lot-page/lot-media-plan";
import type { DepartmentDisplayStyle } from "@auction/domain";
import {
  ArtworkViewerLazy,
  type ImageSlide,
  type ViewerCaption,
} from "@auction/marketing-ui/artwork-viewer";
import type { NamedGalleryImage } from "@auction/types";
import { type ComponentType, useRef, useState } from "react";
import { AnglesView } from "./angles-view";
import type { LotMediaViewProps } from "./lot-media-parts";
import { SideBySideView } from "./side-by-side-view";
import { SingleView } from "./single-view";
import { SwipeView } from "./swipe-view";

/** One presentation per layout: a layout is added here, not in an if-chain. */
const VIEWS: Record<LotMediaLayout, ComponentType<LotMediaViewProps>> = {
  single: SingleView,
  angles: (props) => <AnglesView {...props} mode="contain" />,
  "angles-zoom": (props) => <AnglesView {...props} mode="fill" />,
  faces: (props) => <SideBySideView {...props} mode="faces" />,
  swipe: SwipeView,
  spread: (props) => <SideBySideView {...props} mode="spread" />,
};

type Props = {
  title: string;
  images: NamedGalleryImage[];
  /** The pictures as the viewer draws them, built on the server so no slide code ships to the page. */
  slides: readonly ImageSlide[];
  /** The lot's department style; a wall work by default. */
  displayStyle?: DepartmentDisplayStyle;
  /** Two pictures are the two faces of one piece (coins and medals). */
  pairsTwoFaces?: boolean;
  /** What the viewer says under the work; the title alone by default. */
  caption?: ViewerCaption;
};

/**
 * The picture area of a lot page. The department's display style picks how the pictures are
 * presented (see `lotMediaPlan`); every presentation shares the strip of thumbnails and the
 * full-screen viewer with zoom.
 */
export function LotMedia({
  title,
  images,
  slides,
  displayStyle = "wall",
  pairsTwoFaces = false,
  caption,
}: Props) {
  const [index, setIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const viewer = usePageViewer(setIndex);
  const plan = lotMediaPlan(displayStyle, images.length, { pairsTwoFaces });
  const View = VIEWS[plan.layout];

  return (
    <div
      ref={rootRef}
      className="min-w-0"
      data-media-layout={plan.layout}
      {...(images.length > 0 ? viewerIntent : {})}
    >
      <View
        title={title}
        images={images}
        index={index}
        onIndexChange={setIndex}
        onOpenViewer={(at, pressed) => {
          const target = at ?? index;
          setIndex(target);
          viewer.open(
            target,
            pictureFor(pressed) ?? pagePictureWithin(rootRef.current),
            pressed?.closest<HTMLElement>("button"),
          );
        }}
        stripLabel={plan.stripLabel}
      />
      {images.length > 0 ? (
        <ArtworkViewerLazy
          {...viewer.viewerProps}
          slides={slides}
          caption={caption ?? { title }}
          label={title}
        />
      ) : null}
    </div>
  );
}
