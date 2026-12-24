/** Normalized image for lot/marketing galleries (DIP: consumers use this, not raw URLs). */
export type GalleryImage = {
  src: string;
  alt?: string;
  width?: number;
  height?: number;
  blurDataURL?: string;
  /** The picture's main colour as `#rrggbb`, drawn under it while it loads when there is no preview. */
  dominantHex?: string;
};

/** Shared contract for dot pile, counter, and future position indicators (LSP). */
export type PositionIndicatorProps = {
  total: number;
  index: number;
  onSelect: (i: number) => void;
  onOverflow?: () => void;
  className?: string;
};

/** A gallery picture whose alt text is already written: pictures of a work are never unnamed. */
export type NamedGalleryImage = GalleryImage & { alt: string };

/**
 * Pairs each picture with its alt text and measured size. The alt texts are written by the caller
 * (`artworkImageAlts` in `@auction/marketing-ui/artwork-alt`), so this package stays free of them.
 */
export function toGalleryImages(
  urls: readonly string[],
  alts: readonly string[],
  assets?: readonly GalleryImage[],
): NamedGalleryImage[] {
  if (alts.length !== urls.length) {
    throw new Error(`toGalleryImages: ${urls.length} pictures but ${alts.length} alt texts`);
  }
  return urls.map((src, i) => {
    const asset = assets?.[i];
    const image: NamedGalleryImage = { src, alt: alts[i] as string };
    if (asset?.width != null) image.width = asset.width;
    if (asset?.height != null) image.height = asset.height;
    if (asset?.blurDataURL) image.blurDataURL = asset.blurDataURL;
    if (asset?.dominantHex) image.dominantHex = asset.dominantHex;
    return image;
  });
}

export function formatGalleryIndex(i: number, total: number): string {
  const pad = String(total).length;
  return `${String(i + 1).padStart(pad, "0")} / ${total}`;
}
