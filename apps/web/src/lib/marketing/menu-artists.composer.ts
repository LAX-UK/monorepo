import type { PublicArtistBrowseParams } from "@/lib/data/http/artist.schema";
import {
  MENU_ARTIST_LIMIT,
  type MenuArtistTile,
  selectMenuArtists,
} from "@/lib/marketing/menu-artists";
import { loadMenuTiles } from "@auction/marketing-ui/header/load-menu-asides";
import type { PublicArtistDirectoryRow } from "@auction/types";

/**
 * The header renders on every page, so the menu never waits longer than this for the catalogue;
 * the reads are data-cached, so a warm cache answers well within it.
 */
export const MENU_ARTISTS_TIMEOUT_MS = 1200;

/** Candidates for the top-up: enough that skipping picture-less ones still leaves a full row. */
export const MENU_ARTIST_TOP_UP_FETCH = 12;

/** The slice of the artist directory the menu reads. */
export type MenuArtistDirectory = (
  params: PublicArtistBrowseParams,
) => Promise<{ rows: PublicArtistDirectoryRow[] }>;

/** Featured artists, most lots first, then name (every kind). */
export const FEATURED_MENU_ARTISTS_QUERY: PublicArtistBrowseParams = {
  featuredOnly: true,
  sort: "popular",
  limit: MENU_ARTIST_LIMIT,
};

/** Artists with lots on sale or coming up, most lots first, then name (every kind). */
export const UPCOMING_MENU_ARTISTS_QUERY: PublicArtistBrowseParams = {
  hasUpcoming: true,
  sort: "popular",
  limit: MENU_ARTIST_TOP_UP_FETCH,
};

/**
 * The directory reader answers an empty result on a failure and never throws, so a failed
 * featured read looks like "no featured artists" and the row is built from the upcoming read
 * alone. That topped-up menu is accepted: it is still a good menu, and it corrects itself when
 * the cache window ends. Only when both reads come back empty does the menu fall back to the
 * plain list.
 */
async function loadMenuArtists(directory: MenuArtistDirectory): Promise<MenuArtistTile[]> {
  const [featured, upcoming] = await Promise.all([
    directory(FEATURED_MENU_ARTISTS_QUERY),
    directory(UPCOMING_MENU_ARTISTS_QUERY),
  ]);
  return selectMenuArtists(featured.rows, upcoming.rows);
}

/**
 * The tiles for the Artists menu: none (the plain link list) on any failure and after the
 * timeout, so a slow or broken catalogue never holds up or breaks the header.
 */
export async function composeMenuArtists(
  directory: MenuArtistDirectory,
  timeoutMs: number = MENU_ARTISTS_TIMEOUT_MS,
): Promise<MenuArtistTile[]> {
  const { artists } = await loadMenuTiles({ artists: () => loadMenuArtists(directory) }, timeoutMs);
  return artists ?? [];
}
