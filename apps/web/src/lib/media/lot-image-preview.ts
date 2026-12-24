import type { GalleryImage } from "@auction/types";

/** What a card hands its picture (`MediaImage`) to draw under it while it loads. */
export type MediaPreview = {
  /** The stored preview of the first picture; absent when the list left it off as too large. */
  blurDataURL?: string;
  /** The first picture's main colour as `#rrggbb`. */
  plate?: string;
};

/**
 * The preview and main colour of a lot's first picture, from the list row's `imageAssets`. Pure:
 * absent values stay absent, so a card with neither shows the hatched placeholder as before. The
 * result is spread straight onto the picture, so a card needs no code of its own for either value.
 */
export function lotImagePreview(lot: {
  imageAssets?: readonly GalleryImage[] | undefined;
}): MediaPreview {
  const first = lot.imageAssets?.[0];
  return {
    ...(first?.blurDataURL ? { blurDataURL: first.blurDataURL } : {}),
    ...(first?.dominantHex ? { plate: first.dominantHex } : {}),
  };
}
