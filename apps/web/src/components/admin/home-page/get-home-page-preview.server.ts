import "server-only";

import { buildHomeComposition } from "@/components/sections/home/build-home-composition";
import { type HomePagePreview, explainHomePage } from "@/lib/admin/home-page/home-page-preview";

export type HomePagePreviewResult =
  | { ok: true; preview: HomePagePreview }
  | { ok: false; preview: null };

/**
 * What the public home page shows now, and why. It builds the page with the same function the
 * public page calls (`buildHomeComposition`, through the same 60-second home cache), then reads the
 * result. It reads no session, no watchlist and nothing for "For you".
 */
export async function getHomePagePreview(): Promise<HomePagePreviewResult> {
  try {
    const now = new Date();
    const composition = await buildHomeComposition(now);
    return { ok: true, preview: explainHomePage(composition, now) };
  } catch (err) {
    console.error("[getHomePagePreview] could not build the preview", err);
    return { ok: false, preview: null };
  }
}
