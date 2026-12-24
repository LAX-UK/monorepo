import { SHOP_MENU_LIMIT } from "@/components/header/header-nav.config";
import { isOriginalWorksCategory } from "@/lib/original-works-redirect";
import type { PublicArtistSummary, PublicCategorySummary } from "@auction/shop-contracts";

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

/** The categories a menu lists: those that hold a live edition, not original works, up to six. */
export function selectMenuCategories(
  categories: readonly PublicCategorySummary[],
  limit: number = SHOP_MENU_LIMIT,
): PublicCategorySummary[] {
  return categories
    .filter((category) => category.artworkCount > 0 && !isOriginalWorksCategory(category))
    .slice(0, limit);
}

/** The artists a menu lists: those with at least one edition, up to six. */
export function selectMenuArtists(
  artists: readonly PublicArtistSummary[],
  limit: number = SHOP_MENU_LIMIT,
): PublicArtistSummary[] {
  return artists.filter((artist) => artist.artworkCount > 0).slice(0, limit);
}

/**
 * The categories' tiles. The cover picture fills the frame; a category with no cover uses the
 * newest edition's picture in it (`fallbackPictures`, by slug), whole on the mat; with neither it
 * is the hatch.
 */
export function selectMenuCategoryTiles(
  categories: readonly PublicCategorySummary[],
  fallbackPictures: Readonly<Record<string, string>> = {},
  limit: number = SHOP_MENU_LIMIT,
): ShopMenuTile[] {
  return selectMenuCategories(categories, limit).map((category) => {
    const fallback = fallbackPictures[category.slug];
    const picture: ShopMenuTilePicture = category.imageUrl
      ? { kind: "cover", url: category.imageUrl }
      : fallback
        ? { kind: "work", url: fallback }
        : { kind: "none" };
    return {
      id: category.slug,
      title: category.label,
      href: `/categories/${category.slug}`,
      picture,
      line: null,
    };
  });
}

/**
 * Artists with at least one edition: the portrait fills the frame, else the newest edition's
 * picture sits whole on the mat, else initials. Fewer than three artists give no tiles, so the
 * entry stays the plain link it is today.
 */
export function selectMenuArtistTiles(
  artists: readonly PublicArtistSummary[],
  limit: number = SHOP_MENU_LIMIT,
): ShopMenuTile[] {
  const tiles = selectMenuArtists(artists, limit).map((artist): ShopMenuTile => {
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
