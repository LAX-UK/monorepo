import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import type { ViewerSlide } from "@auction/marketing-ui/artwork-viewer";
import type { SaleDayMedia } from "@auction/types";
import { toImageSlide } from "./image-slides";

function resolved(src: string): string {
  return resolveMediaSrc(src) ?? src;
}

/**
 * The sale-day photos and clips as viewer slides. A photo with no alt text of its own is named
 * by its caption, then by `fallbackAlt`, so the viewer never announces an unnamed picture. A
 * caption is also the slide's own, shown instead of the sale's title.
 */
export function toDayMediaSlides(
  items: readonly SaleDayMedia[],
  fallbackAlt: (index: number) => string,
): ViewerSlide[] {
  return items.map((item, index) => {
    if (item.mediaType === "video") {
      return {
        kind: "video",
        src: resolved(item.src),
        ...(item.posterSrc ? { poster: resolved(item.posterSrc) } : {}),
        ...(item.caption ? { caption: item.caption } : {}),
      };
    }
    const photo = toImageSlide({
      src: item.src,
      alt: item.alt || item.caption || fallbackAlt(index),
      ...(item.width ? { width: item.width } : {}),
      ...(item.height ? { height: item.height } : {}),
      ...(item.blurDataURL ? { blurDataURL: item.blurDataURL } : {}),
      ...(item.dominantHex ? { dominantHex: item.dominantHex } : {}),
    });
    return item.caption ? { ...photo, caption: item.caption } : photo;
  });
}
