import { isOptimisable, nextImageUrl } from "@auction/marketing-ui/media/next-image-src-set";

/** One of Next's default `images.imageSizes`: the strip's 48px thumbnails on a screen up to 2.5x. */
const THUMB_WIDTH = 128;

/**
 * The host shop's media lives on. It is the one remote host `images.remotePatterns` always names
 * in `next.config.ts`; the hosts added at build time are not known in the browser, so pictures
 * from them are left as they are.
 */
const MEDIA_CDN_HOST = "lax-media.lon1.cdn.digitaloceanspaces.com";

function canResize(src: string): boolean {
  if (!isOptimisable(src)) return false;
  if (src.startsWith("/")) return true;
  try {
    const url = new URL(src);
    return url.protocol === "https:" && url.hostname === MEDIA_CDN_HOST;
  } catch {
    return false;
  }
}

/** A 128px copy of `original` from the image route, or null when the route cannot serve it. */
export function thumbSrc(original: string): string | null {
  return canResize(original) ? nextImageUrl(original, THUMB_WIDTH) : null;
}
