import {
  SHOP_MENU_TILE_LIMIT,
  type ShopMenuTile,
  selectMenuArtistTiles,
  selectMenuCategoryTiles,
} from "@/lib/header-menus/shop-menu-tiles";
import { loadMenuTiles } from "@auction/marketing-ui/header/load-menu-asides";
import type { PublicArtistList, PublicCategoryList } from "@auction/shop-contracts";

/**
 * The header renders on every page, so the menus never wait longer than this for the catalogue;
 * the reads are data-cached, so a warm cache answers well within it.
 */
export const SHOP_MENU_TILES_TIMEOUT_MS = 1200;

/** The catalogue reads behind the tiles, injected so the composer needs no network to test. */
export type ShopMenuTileSources = {
  listArtists: (input: {
    limit: number;
    placement?: "featured_artists";
    sort?: "nameAsc";
  }) => Promise<PublicArtistList>;
  listCategories: (input: { limit: number }) => Promise<PublicCategoryList>;
};

/** Each menu's tiles; `null` leaves that panel the plain list. */
export type ShopMenuTiles = {
  editions: ShopMenuTile[] | null;
  artists: ShopMenuTile[] | null;
};

async function loadCategoryTiles(sources: ShopMenuTileSources): Promise<ShopMenuTile[]> {
  const categories = await sources.listCategories({ limit: SHOP_MENU_TILE_LIMIT });
  return selectMenuCategoryTiles(categories.items);
}

async function loadArtistTiles(sources: ShopMenuTileSources): Promise<ShopMenuTile[]> {
  const curated = await sources.listArtists({
    limit: SHOP_MENU_TILE_LIMIT,
    placement: "featured_artists",
  });
  // The placement is curated in lax admin and may be empty; fall back to artists by name.
  const artists =
    curated.items.length > 0
      ? curated
      : await sources.listArtists({ limit: SHOP_MENU_TILE_LIMIT, sort: "nameAsc" });
  return selectMenuArtistTiles(artists.items);
}

/**
 * The tiles for the Editions and Artists menus. A menu whose read fails, runs past the timeout or
 * has nothing to show is `null`, so its panel stays today's plain list and no message appears. The
 * two menus are read in parallel, so one slow read never holds up the other.
 */
export function composeShopMenuTiles(
  sources: ShopMenuTileSources,
  timeoutMs: number = SHOP_MENU_TILES_TIMEOUT_MS,
): Promise<ShopMenuTiles> {
  return loadMenuTiles(
    {
      editions: () => loadCategoryTiles(sources),
      artists: () => loadArtistTiles(sources),
    },
    timeoutMs,
  );
}
