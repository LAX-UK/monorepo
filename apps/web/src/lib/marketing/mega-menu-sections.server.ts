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
import type { MenuAuctions } from "@/lib/marketing/menu-auctions";
import { loadCachedMenuAuctions } from "@/lib/marketing/menu-auctions.server";
import type { MenuResults } from "@/lib/marketing/menu-results";
import { loadCachedMenuResults } from "@/lib/marketing/menu-results.server";
import type { MenuSellPromo } from "@/lib/marketing/menu-sell-promo";
import { loadCachedMenuSellPromo } from "@/lib/marketing/menu-sell-promo.server";
import { applyNavActivity } from "@/lib/marketing/nav-activity";
import { loadNavActivity } from "@/lib/marketing/nav-activity.server";
import { cache } from "react";

/** Gives the Artists column the chosen names for the phone menu, without mutating the catalog. */
function withFeaturedArtistLinks(
  sections: MegaMenuSection[],
  artists: readonly MenuArtistTile[],
): MegaMenuSection[] {
  if (artists.length === 0) return sections;
  return sections.map((section) =>
    section.id === "artists"
      ? {
          ...section,
          featuredLinks: artists.map((artist) => ({ href: artist.href, label: artist.name })),
        }
      : section,
  );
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

/** The header's menu: its sections, and the artists whose pictures the Artists panel shows. */
export type CachedMegaMenu = {
  sections: MegaMenuSection[];
  /** Empty when there is nothing to show; the Artists panel is then the plain list. */
  artists: MenuArtistTile[];
  /** Null when there is nothing to show; the Auctions panel is then the plain list. */
  auctions: MenuAuctions | null;
  /** Null when there is nothing to show; Results is then the plain link. */
  results: MenuResults | null;
  /** Null when staff set no Sell cover; the Sell panel is then the plain list. */
  sellPromo: MenuSellPromo | null;
};

/**
 * Session-free mega menu for cacheable marketing chrome (guest dashboard href rewrite). Items that
 * point at an empty live list are left out, using what the catalogue holds this minute.
 */
export const loadCachedMegaMenu = cache(async (): Promise<CachedMegaMenu> => {
  const [activity, artists, auctions, results, sellPromo] = await Promise.all([
    loadNavActivity(),
    loadMenuArtistsOrNone(),
    loadCachedMenuAuctions(),
    loadCachedMenuResults(),
    loadCachedMenuSellPromo(),
  ]);
  const base = applyNavActivity(getMarketingMegaMenuSections(), activity);
  return {
    sections: rewriteMegaMenuForGuest(withFeaturedArtistLinks(base, artists)),
    artists,
    auctions,
    results,
    sellPromo,
  };
});
