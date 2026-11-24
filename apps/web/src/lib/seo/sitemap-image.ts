import { absoluteMediaUrl } from "@/lib/media/absolute-media-url";

const XML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

/** Next writes `image:loc` verbatim, so an unescaped `&` would invalidate the whole sitemap. */
function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => XML_ENTITIES[char] ?? char);
}

/**
 * XML-safe absolute `image:loc` for one picture, from the same media resolver
 * the pages use. `null` when there is no usable picture.
 */
export function sitemapImageLoc(src: string | null | undefined, base: string): string | null {
  const url = absoluteMediaUrl(src, base);
  return url ? escapeXml(url) : null;
}

/** `image:loc` entry for a lot's main picture; empty when the lot has no usable one. */
export function lotSitemapImages(images: readonly string[] | undefined, base: string): string[] {
  const loc = sitemapImageLoc(
    images?.find((src) => src.trim()),
    base,
  );
  return loc ? [loc] : [];
}
