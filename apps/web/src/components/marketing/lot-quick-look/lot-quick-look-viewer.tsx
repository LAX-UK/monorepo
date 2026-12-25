"use client";

import { toImageSlides } from "@/components/artwork-viewer/image-slides";
import { lotViewerCaption } from "@/components/artwork-viewer/lot-viewer-caption";
import { type ArtworkViewerBinding, ArtworkViewerLazy } from "@auction/marketing-ui/artwork-viewer";
import { toGalleryImages } from "@auction/types";
import { useMemo } from "react";
import type { LotQuickLookVM } from "./types";

type Props = {
  vm: Pick<LotQuickLookVM, "title" | "artist" | "imageAlt" | "imageAlts" | "medium" | "dimensions">;
  images: string[];
  /** The viewer's state, from `usePageViewer`; the quick look opens it from the hero picture. */
  viewer: ArtworkViewerBinding;
};

/** Full-screen viewer for the quick look's hero picture; it opens on top of the quick look. */
export function LotQuickLookViewer({ vm, images, viewer }: Props) {
  const { title, imageAlt, imageAlts, artist, medium, dimensions } = vm;
  const slides = useMemo(
    () =>
      toImageSlides(
        toGalleryImages(
          images,
          images.map((_, i) => imageAlts?.[i] ?? imageAlt),
        ),
      ),
    [images, imageAlts, imageAlt],
  );
  const caption = useMemo(
    () => lotViewerCaption({ title, artist, medium, dimensions }),
    [title, artist, medium, dimensions],
  );
  if (slides.length === 0) return null;
  return (
    <ArtworkViewerLazy {...viewer.viewerProps} slides={slides} caption={caption} label={title} />
  );
}
