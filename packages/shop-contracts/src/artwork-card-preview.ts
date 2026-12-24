import type { PublicArtworkSummary } from "./artwork-public.js";

/** What a catalogue card hands its picture to draw under it while it loads. */
export type ArtworkCardPreview = {
  /** The stored preview of the work's picture; absent when the list left it off. */
  imageBlurDataUrl?: string;
  /** The picture's main colour as `#rrggbb`. */
  imagePlate?: string;
};

/**
 * The preview and main colour of a summary's picture. Pure: a summary from an older shop-api, or
 * one with neither stored, gives `{}` and the card shows the hatched placeholder as before.
 */
export function artworkCardPreview(
  item: Pick<PublicArtworkSummary, "imageBlurDataUrl" | "imagePlate">,
): ArtworkCardPreview {
  return {
    ...(item.imageBlurDataUrl ? { imageBlurDataUrl: item.imageBlurDataUrl } : {}),
    ...(item.imagePlate ? { imagePlate: item.imagePlate } : {}),
  };
}
