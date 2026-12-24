import { SHOP_MENU_LIMIT, type ShopHeaderNavData } from "@/components/header/header-nav.config";
import {
  type ShopMenuTile,
  selectMenuArtistTiles,
  selectMenuArtists,
  selectMenuCategories,
  selectMenuCategoryTiles,
} from "@/lib/header-menus/shop-menu-tiles";
import type {
  PublicArtistList,
  PublicArtistSummary,
  PublicArtworkList,
  PublicCategoryList,
  PublicCategorySummary,
} from "@auction/shop-contracts";

/**
 * The header renders on every page, so the menus never wait longer than this for the catalogue;
 * the reads are data-cached, so a warm cache answers well within it.
 */
export const SHOP_MENU_CATALOGUE_TIMEOUT_MS = 1200;

/** The catalogue reads behind the menus, injected so the reader needs no network to test. */
export type ShopMenuCatalogueSources = {
  listArtists: (input: {
    limit: number;
    placement?: "featured_artists";
    sort?: "nameAsc";
  }) => Promise<PublicArtistList>;
  listCategories: (input: { limit: number }) => Promise<PublicCategoryList>;
  /** The newest editions of one category, for the picture of a category with no cover. */
  listCategoryEditions: (input: {
    categorySlug: string;
    limit: number;
  }) => Promise<PublicArtworkList>;
};

/**
 * What the header's menus are drawn from, as the shop API returned it. A list is `null` when its
 * read failed or ran past the budget, so that menu stays a plain list and the other still draws.
 */
export type ShopMenuCatalogue = {
  artists: readonly PublicArtistSummary[] | null;
  categories: readonly PublicCategorySummary[] | null;
  /** Newest edition picture by category slug, for categories with no cover of their own. */
  categoryPictures: Readonly<Record<string, string>>;
};

/** Each menu's tiles; `null` leaves that panel the plain list. */
export type ShopMenuTiles = {
  editions: ShopMenuTile[] | null;
  artists: ShopMenuTile[] | null;
};

async function readArtists(sources: ShopMenuCatalogueSources): Promise<PublicArtistSummary[]> {
  const curated = await sources.listArtists({
    limit: SHOP_MENU_LIMIT,
    placement: "featured_artists",
  });
  // The placement is curated in lax admin and may be empty; fall back to artists by name.
  const artists =
    curated.items.length > 0
      ? curated
      : await sources.listArtists({ limit: SHOP_MENU_LIMIT, sort: "nameAsc" });
  return artists.items;
}

/**
 * Reads the artists and categories the menus draw, plus the newest edition's picture for each
 * listed category without a cover. Everything shares one budget: a list that is not in by then is
 * `null`, and a picture that is not in is left out (the hatch), so a slow read costs one tile's
 * picture, never the menu. The reads are the header's own cached ones, so nothing here adds a
 * second copy of the data.
 */
export async function readShopMenuCatalogue(
  sources: ShopMenuCatalogueSources,
  timeoutMs: number = SHOP_MENU_CATALOGUE_TIMEOUT_MS,
): Promise<ShopMenuCatalogue> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), timeoutMs);
  });
  const within = <T>(read: Promise<T>): Promise<T | null> =>
    Promise.race([read, budget]).then(
      (value) => (value === "late" ? null : (value as T)),
      () => null,
    );
  try {
    const [artists, categories] = await Promise.all([
      within(readArtists(sources)),
      within(sources.listCategories({ limit: SHOP_MENU_LIMIT }).then((list) => list.items)),
    ]);
    const categoryPictures: Record<string, string> = {};
    const withoutCover = selectMenuCategories(categories ?? []).filter((c) => !c.imageUrl);
    await within(
      Promise.all(
        withoutCover.map((category) =>
          sources
            .listCategoryEditions({ categorySlug: category.slug, limit: 1 })
            .then((list) => {
              const url = list.items[0]?.imageUrl;
              if (url) categoryPictures[category.slug] = url;
            })
            .catch(() => undefined),
        ),
      ),
    );
    return { artists, categories, categoryPictures: { ...categoryPictures } };
  } finally {
    clearTimeout(timer);
  }
}

/** Menu data for the header; null (plain menus) unless both lists were read. */
export function toShopHeaderNav(catalogue: ShopMenuCatalogue): ShopHeaderNavData | null {
  if (!catalogue.artists || !catalogue.categories) return null;
  return {
    artists: selectMenuArtists(catalogue.artists).map((artist) => ({
      name: artist.name,
      href: `/artists/${artist.slug}`,
      imageUrl: artist.portraitUrl,
    })),
    categories: selectMenuCategories(catalogue.categories).map((category) => ({
      label: category.label,
      href: `/categories/${category.slug}`,
    })),
  };
}

/** The tiles for the Editions and Artists menus; a menu with nothing to show is `null`. */
export function toShopMenuTiles(catalogue: ShopMenuCatalogue): ShopMenuTiles {
  const editions = catalogue.categories
    ? selectMenuCategoryTiles(catalogue.categories, catalogue.categoryPictures)
    : [];
  const artists = catalogue.artists ? selectMenuArtistTiles(catalogue.artists) : [];
  return {
    editions: editions.length > 0 ? editions : null,
    artists: artists.length > 0 ? artists : null,
  };
}
