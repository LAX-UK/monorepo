import "server-only";

import { getServerHomeSellingImage } from "@/lib/data/http/home-selling-image.server";

export type HomePageSettingsPageData =
  | { sellingImageKey: string | null; loadError: null }
  | { sellingImageKey: null; loadError: string };

/** The home page's settings, or what to tell staff when LAX Bid did not answer. */
export async function loadHomePageSettingsPage(): Promise<HomePageSettingsPageData> {
  const load = await getServerHomeSellingImage();
  if (load.ok) return { sellingImageKey: load.imageKey, loadError: null };
  return { sellingImageKey: null, loadError: "LAX Bid did not answer. Try again in a moment." };
}
