import { isOriginalWorksCategory } from "@/lib/original-works-redirect";
import type { PublicArtistSummary, PublicCategorySummary } from "@auction/shop-contracts";

/** The most tiles a menu row draws; CSS shows 4, 5 or 6 of them by width. */
export const SHOP_MENU_TILE_LIMIT = 6;

/** An Artists panel needs at least this many artists; below it the entry stays a plain link. */
export const SHOP_MENU_MIN_ARTIST_TILES = 3;

/** Where a tile's picture comes from; the drawing code turns it into a node. */
export type ShopMenuTilePicture =
  | { kind: "cover"; url: string }
  | { kind: "work"; url: string }
  | { kind: "none" };

/** One tile of a lax shop header menu, ready to draw. */
export type ShopMenuTile = {
  id: string;
  title: string;
  href: string;
  picture: ShopMenuTilePicture;
  /** The quiet line under the title; null when there is nothing to say. */
  line: string | null;
};

/** Categories that hold a live edition, with their cover picture, else the hatched placeholder. */
export function selectMenuCategoryTiles(
  categories: readonly PublicCategorySummary[],
  limit: number = SHOP_MENU_TILE_LIMIT,
): ShopMenuTile[] {
  return categories
    .filter((category) => category.artworkCount > 0 && !isOriginalWorksCategory(category))
    .slice(0, limit)
    .map((category) => ({
      id: category.slug,
      title: category.label,
      href: `/categories/${category.slug}`,
      picture: category.imageUrl ? { kind: "cover", url: category.imageUrl } : { kind: "none" },
      line: null,
    }));
}

/**
 * Artists with at least one edition: the portrait fills the frame, else the newest edition's
 * picture sits whole on the mat, else initials. Fewer than three artists give no tiles, so the
 * entry stays the plain link it is today.
 */
export function selectMenuArtistTiles(
  artists: readonly PublicArtistSummary[],
  limit: number = SHOP_MENU_TILE_LIMIT,
): ShopMenuTile[] {
  const tiles = artists
    .filter((artist) => artist.artworkCount > 0)
    .slice(0, limit)
    .map((artist): ShopMenuTile => {
      const picture: ShopMenuTilePicture = artist.portraitUrl
        ? { kind: "cover", url: artist.portraitUrl }
        : artist.leadImageUrl
          ? { kind: "work", url: artist.leadImageUrl }
          : { kind: "none" };
      return {
        id: artist.slug,
        title: artist.name,
        href: `/artists/${artist.slug}`,
        picture,
        line: artist.discipline,
      };
    });
  return tiles.length < SHOP_MENU_MIN_ARTIST_TILES ? [] : tiles;
}
