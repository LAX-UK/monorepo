"use client";

import { GalleryLightbox } from "@/components/gallery/engine/gallery-lightbox";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { toGalleryImages } from "@auction/types";

type Props = {
  /** What the lot's first picture shows; names every picture that has no alt text of its own. */
  imageAlt: string;
  images: string[];
  /** The alt text of each picture, written on the server; one per picture. */
  imageAlts?: string[] | undefined;
  index: number;
  open: boolean;
  onIndexChange: (index: number) => void;
  onClose: () => void;
};

/** Full-screen image viewer for quick-look hero tap. */
export function LotQuickLookLightbox({
  imageAlt,
  images,
  imageAlts,
  index,
  open,
  onIndexChange,
  onClose,
}: Props) {
  const reduceMotion = useReducedMotion();
  const galleryImages = toGalleryImages(
    images,
    images.map((_, i) => imageAlts?.[i] ?? imageAlt),
  );
  const animation = reduceMotion ? { fade: 0, swipe: 0 } : { fade: 250, swipe: 300 };

  if (galleryImages.length === 0) return null;

  return (
    <GalleryLightbox
      images={galleryImages}
      index={index}
      open={open}
      onIndexChange={onIndexChange}
      onClose={onClose}
      animation={animation}
    />
  );
}
