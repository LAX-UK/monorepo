import "server-only";

import type { MegaMenuSection } from "@/components/layout/header-nav-config";
import { fetchPublicArtistBrowse } from "@/lib/data/http/artist.reader";
import { CATALOGUE_FETCH_POLICIES } from "@/lib/data/http/catalogue-fetch";
import { getMarketingMegaMenuSections } from "@/lib/marketing/mega-menu-catalog";
import { rewriteMegaMenuForGuest } from "@/lib/marketing/mega-menu-href-rewrite";
import type { MenuArtistTile } from "@/lib/marketing/menu-artists";
import {
  type MenuArtistDirectory,
  composeMenuArtists,
} from "@/lib/marketing/menu-artists.composer";
import { applyNavActivity } from "@/lib/marketing/nav-activity";
import { loadNavActivity } from "@/lib/marketing/nav-activity.server";
import { cache } from "react";

/** Prepends the menu artists' names to the Artists column without mutating the catalog. */
function mergeArtistTeasersIntoSections(
  sections: MegaMenuSection[],
  artists: readonly MenuArtistTile[],
): MegaMenuSection[] {
  if (artists.length === 0) return sections;
  return sections.map((section) => {
    if (section.id !== "artists") return section;
    const teasers = artists.map((artist) => ({ href: artist.href, label: artist.name }));
    return { ...section, items: [...teasers, ...section.items] };
  });
}

/**
 * A hung API call must not hold a socket open, so each read is aborted after this long. It is
 * far longer than the 1.2 s the header waits: the wait is a race that leaves the read running, so
 * a slow read that does succeed still fills the five-minute cache for the next page.
 */
export const MENU_ARTIST_READ_ABORT_MS = 10_000;

/** The directory read behind the menu, in the menu's cache window and under its tag. */
const readMenuArtistDirectory: MenuArtistDirectory = (params) =>
  fetchPublicArtistBrowse(params, {
    policy: CATALOGUE_FETCH_POLICIES.megaMenu,
    signal: AbortSignal.timeout(MENU_ARTIST_READ_ABORT_MS),
  });

/** The menu's artists, or none (the plain link list) while artists are off or the read fails. */
async function loadMenuArtistsOrNone(): Promise<MenuArtistTile[]> {
  if (process.env.NEXT_PUBLIC_ENABLE_ARTISTS === "false") return [];
  return composeMenuArtists(readMenuArtistDirectory);
}

/**
 * Session-free mega menu for cacheable marketing chrome (guest dashboard href rewrite). Items that
 * point at an empty live list are left out, using what the catalogue holds this minute.
 */
export const loadCachedMegaMenuSections = cache(async (): Promise<MegaMenuSection[]> => {
  const [activity, artists] = await Promise.all([loadNavActivity(), loadMenuArtistsOrNone()]);
  const base = applyNavActivity(getMarketingMegaMenuSections(), activity);
  return rewriteMegaMenuForGuest(mergeArtistTeasersIntoSections(base, artists));
});

/** @deprecated Prefer {@link loadCachedMegaMenuSections} — kept for callers that need session-aware hrefs. */
export async function loadMegaMenuSections(): Promise<MegaMenuSection[]> {
  return loadCachedMegaMenuSections();
}
