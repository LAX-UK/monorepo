import { HOME_SECTION_LIMITS } from "@/lib/home-sections/limits";
import type { HomeAlerts } from "@/lib/home-sections/types";
import { resolveMediaSrc } from "@/lib/media/resolve-media-src";

export type AlertPictureSource = readonly (string | null | undefined)[];

/**
 * The alerts panel: up to three works beside the sign-up, so it shows what the emails are about.
 * Each source is tried in turn (the caller orders them, most telling first); a picture already
 * taken is skipped, and the panel stops at three. With no photographs it stands on its words alone.
 * A source may name a stored file by its key; every thumbnail leaves here as a loadable media URL.
 */
export function buildAlerts(sources: readonly AlertPictureSource[]): HomeAlerts {
  const { max } = HOME_SECTION_LIMITS.alertThumbnails;
  const taken = new Set<string>();
  for (const source of sources) {
    for (const url of source) {
      if (taken.size >= max) break;
      const src = resolveMediaSrc(url);
      if (src) taken.add(src);
    }
    if (taken.size >= max) break;
  }
  return { thumbnails: [...taken].map((src) => ({ src })) };
}
