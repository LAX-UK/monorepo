import "server-only";

import {
  CATALOGUE_ARTISTS_TAG,
  CATALOGUE_HOME_TAG,
  CATALOGUE_LOTS_TAG,
  CATALOGUE_MEGA_MENU_TAG,
  CATALOGUE_PRESS_TAG,
  CATALOGUE_SALES_TAG,
} from "@/lib/data/cache-tags";
import { revalidateTag } from "next/cache";

/** Invalidate anonymous catalogue Data Cache tags after publish/admin mutations. */
export function revalidateCatalogueCache(): void {
  revalidateTag(CATALOGUE_LOTS_TAG, { expire: 0 });
  revalidateTag(CATALOGUE_SALES_TAG, { expire: 0 });
  revalidateTag(CATALOGUE_HOME_TAG, { expire: 0 });
  revalidateTag(CATALOGUE_ARTISTS_TAG, { expire: 0 });
  revalidateTag(CATALOGUE_MEGA_MENU_TAG, { expire: 0 });
  revalidateTag(CATALOGUE_PRESS_TAG, { expire: 0 });
}

/**
 * Invalidate what shows a changed artist profile: the directory reads and the Artists menu (its
 * featured choice and pictures), so a staff save shows on the next page load.
 */
export function revalidateArtistCatalogueCache(): void {
  revalidateTag(CATALOGUE_ARTISTS_TAG, { expire: 0 });
  revalidateTag(CATALOGUE_MEGA_MENU_TAG, { expire: 0 });
}
