"use client";

import { GalleryMediaPlaceholder } from "@/components/gallery/parts/gallery-media-placeholder";
import type { Render } from "yet-another-react-lightbox";

/**
 * The lightbox centres its loading and error content in an absolutely positioned box with no size
 * of its own, so a filling placeholder would collapse to nothing. This frame gives it the slide's
 * box (the same caps the image is shown within) for the placeholder to fill.
 */
const LIGHTBOX_PLACEHOLDER_FRAME = "relative h-[min(70vh,900px)] w-[min(90vw,900px)]";

/**
 * The LAX hatched placeholder in place of the library's spinner and error icon, for every image
 * viewer. `label` names what is loading, as the viewer's thumbnails do ("Lot artwork").
 */
export function lightboxRender(label: string): Pick<Render, "iconLoading" | "iconError"> {
  return {
    iconLoading: () => (
      <div className={LIGHTBOX_PLACEHOLDER_FRAME} data-testid="lightbox-placeholder-frame">
        <GalleryMediaPlaceholder variant="lightbox" label={label} loading fill />
      </div>
    ),
    iconError: () => (
      <div className={LIGHTBOX_PLACEHOLDER_FRAME} data-testid="lightbox-placeholder-frame">
        <GalleryMediaPlaceholder variant="lightbox" label={label} fill />
      </div>
    ),
  };
}
