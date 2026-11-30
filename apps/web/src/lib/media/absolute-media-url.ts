import { resolveMediaSrc } from "@/lib/media/resolve-media-src";

/**
 * Crawlable absolute URL for a media src: resolved like the pages resolve it,
 * root-relative paths anchored to the site origin and the result normalised.
 * `null` when there is no usable picture (blank, unresolvable, `data:`/`blob:`).
 */
export function absoluteMediaUrl(src: string | null | undefined, base: string): string | null {
  const resolved = resolveMediaSrc(src);
  if (!resolved || resolved.startsWith("data:") || resolved.startsWith("blob:")) return null;
  try {
    return new URL(resolved, base).href;
  } catch {
    return null;
  }
}
