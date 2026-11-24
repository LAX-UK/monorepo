import { resolveMediaSrc } from "@/lib/media/resolve-media-src";

/**
 * `image:loc` entry for a lot's main picture: absolute, from the same media
 * resolver the pages use. Empty when the lot has no usable picture.
 */
export function lotSitemapImages(images: readonly string[] | undefined, base: string): string[] {
  const main = resolveMediaSrc(images?.find((src) => src?.trim()));
  if (!main || main.startsWith("data:") || main.startsWith("blob:")) return [];
  return [main.startsWith("/") ? `${base}${main}` : main];
}
