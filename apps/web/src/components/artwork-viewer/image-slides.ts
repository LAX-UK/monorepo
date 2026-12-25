import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import type { ImageSlide } from "@auction/marketing-ui/artwork-viewer";
import type { NamedGalleryImage } from "@auction/types";
import { fittedSrc, thumbSrc } from "./fitted-src";

/**
 * One picture of a work as the viewer draws it: fitted copy first, the original for zoom, and a
 * small copy for the strip.
 */
export function toImageSlide(image: NamedGalleryImage): ImageSlide {
  const original = resolveMediaSrc(image.src) ?? image.src;
  const fitted = fittedSrc(original, image.width);
  const thumb = thumbSrc(original);
  return {
    kind: "image",
    src: fitted ?? original,
    alt: image.alt,
    ...(fitted ? { zoomSrc: original } : {}),
    ...(thumb ? { thumbSrc: thumb } : {}),
    ...(image.width ? { width: image.width } : {}),
    ...(image.height ? { height: image.height } : {}),
    ...(image.blurDataURL ? { blurDataURL: image.blurDataURL } : {}),
    ...(image.dominantHex ? { plate: image.dominantHex } : {}),
  };
}

export function toImageSlides(images: readonly NamedGalleryImage[]): ImageSlide[] {
  return images.map(toImageSlide);
}
