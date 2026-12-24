import "server-only";

import { readShopMenuCatalogue } from "@/lib/header-menus/shop-menu-catalogue";
import {
  fetchPublicArtists,
  fetchPublicArtworks,
  fetchPublicCategories,
} from "@/lib/shop-api.server";
import { cache } from "react";

/**
 * The catalogue behind both header menus, read once per request. The reads are the header's own,
 * in their five-minute window under the `shop:categories` and `shop:artists` tags, so a purge of
 * those tags refreshes the menus. A category's fallback picture is an artworks read under
 * `shop:artworks`, so it changes with the window.
 */
export const loadShopMenuCatalogue = cache(() =>
  readShopMenuCatalogue({
    listArtists: fetchPublicArtists,
    listCategories: fetchPublicCategories,
    listCategoryEditions: fetchPublicArtworks,
  }),
);
