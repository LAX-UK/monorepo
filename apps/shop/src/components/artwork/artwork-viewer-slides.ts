import type { ArtworkGalleryImageVm } from "@/lib/artwork/artwork-product-page.vm";
import type { ViewerCaption, ViewerSlide } from "@auction/marketing-ui/artwork-viewer";

/**
 * What the shared viewer shows for an edition: each photograph, in the page's order. The page
 * stage lists the photographs first and the "To scale" slide after them, so a photograph's place
 * in the viewer is the same number as its place on the page, in both directions.
 */
export function toViewerSlides(images: readonly ArtworkGalleryImageVm[]): ViewerSlide[] {
  return images.map((image) => ({
    kind: "image",
    src: image.url,
    alt: image.alt,
    ...(image.blurDataUrl ? { blurDataURL: image.blurDataUrl } : {}),
    ...(image.plate ? { plate: image.plate } : {}),
  }));
}

export type ArtworkViewerCaptionInput = {
  title: string;
  artist?: string | undefined;
  year?: number | null | undefined;
  /** The print's description and size, e.g. "Giclée print on cotton rag · 60 × 45 cm". */
  details?: string | null | undefined;
};

/** The one-line caption under the work: title, maker and year, then what the print is. */
export function toViewerCaption(input: ArtworkViewerCaptionInput): ViewerCaption {
  return {
    title: input.title,
    ...(input.artist ? { artist: input.artist } : {}),
    ...(input.year ? { year: String(input.year) } : {}),
    ...(input.details ? { medium: input.details } : {}),
  };
}
