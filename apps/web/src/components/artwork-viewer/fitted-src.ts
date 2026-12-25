import { LAX_IMAGE_ROUTE_HOSTS } from "@/lib/media/bid-image-hosts";

/**
 * The picture the viewer shows while fitted to the screen. The original file can be many
 * megabytes, so a larger picture is shown as a resized copy from the image route and the
 * original is swapped in only once the picture is zoomed (the slide's `zoomSrc`).
 */

/** One of the app's `images.deviceSizes`, wide enough for a full-screen picture. */
const FITTED_WIDTH = 1920;

/** The image route's default quality. */
const FITTED_QUALITY = 75;

/**
 * A source the image route will serve: a path on this site, or a picture on a host LAX hosts
 * pictures on. Any other host is refused by the route (see `images.remotePatterns` in
 * `next.config.ts`), so such a picture is shown as it is rather than risk a broken one.
 */
function canResize(src: string): boolean {
  if (src.startsWith("/")) return !src.startsWith("//") && !src.endsWith(".svg");
  try {
    const url = new URL(src);
    return url.protocol === "https:" && LAX_IMAGE_ROUTE_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * The resized copy of `original`, or null when the original should be shown as it is: the
 * picture's width is unknown or already fits, or the image route cannot serve it. Not knowing
 * the width keeps today's behaviour (the original) rather than risk a refused resize.
 */
export function fittedSrc(original: string, width: number | undefined): string | null {
  if (width === undefined || width <= FITTED_WIDTH || !canResize(original)) return null;
  return `/_next/image?url=${encodeURIComponent(original)}&w=${FITTED_WIDTH}&q=${FITTED_QUALITY}`;
}
