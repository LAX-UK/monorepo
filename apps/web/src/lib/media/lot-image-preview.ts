import type { GalleryImage } from "@auction/types";

/** What a lot card hands its picture to draw under it while it loads. */
export type LotImagePreview = {
  /** The stored preview of the lot's first picture; absent when the list left it off as too large. */
  imageBlurDataURL?: string;
  /** The first picture's main colour as `#rrggbb`. */
  imagePlate?: string;
};

/**
 * The preview and main colour of a lot's first picture, from the list row's `imageAssets`. Pure:
 * absent values stay absent, so a card with neither shows the hatched placeholder as before.
 */
export function lotImagePreview(lot: {
  imageAssets?: readonly GalleryImage[] | undefined;
}): LotImagePreview {
  const first = lot.imageAssets?.[0];
  return {
    ...(first?.blurDataURL ? { imageBlurDataURL: first.blurDataURL } : {}),
    ...(first?.dominantHex ? { imagePlate: first.dominantHex } : {}),
  };
}
