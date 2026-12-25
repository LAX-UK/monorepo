import { LAX_IMAGE_ROUTE_HOSTS } from "@/lib/media/bid-image-hosts";
import { isOptimisable, nextImageUrl } from "@auction/marketing-ui/media/next-image-src-set";

/**
 * The picture the viewer shows while fitted to the screen. The original file can be many
 * megabytes, so a larger picture is shown as a resized copy from the image route and the
 * original is swapped in only once the picture is zoomed (the slide's `zoomSrc`).
 */

/** One of the app's `images.deviceSizes`, wide enough for a full-screen picture. */
const FITTED_WIDTH = 1920;

/** One of the app's `images.imageSizes`: the strip's 48px thumbnails on a screen up to 2.5x. */
const THUMB_WIDTH = 128;

/**
 * A source to resize: a path on this site, or a picture on a host LAX hosts pictures on. The
 * route also serves the other hosts it allows (`images.remotePatterns` in `next.config.ts`), but
 * those pictures belong to others and are shown as they are; only LAX's own are resized here.
 */
function canResize(src: string): boolean {
  if (!isOptimisable(src)) return false;
  if (src.startsWith("/")) return true;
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
  return nextImageUrl(original, FITTED_WIDTH);
}

/**
 * The strip thumbnail's copy of `original`, or null when the image route cannot serve it. Unlike
 * the fitted copy it does not wait for a known width: a thumbnail is always far smaller than the
 * picture, and a strip of originals would ask for every full-size file at once.
 */
export function thumbSrc(original: string): string | null {
  return canResize(original) ? nextImageUrl(original, THUMB_WIDTH) : null;
}
