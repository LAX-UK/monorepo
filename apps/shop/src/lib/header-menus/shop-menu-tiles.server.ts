import "server-only";

import { composeShopMenuTiles } from "@/lib/header-menus/shop-menu-tiles.composer";
import { fetchPublicArtists, fetchPublicCategories } from "@/lib/shop-api.server";
import { cache } from "react";

/**
 * The menus' tiles, once per request. The reads are the header's own, in their five-minute window
 * under the `shop:categories` and `shop:artists` tags, so a catalogue write that purges those
 * tags refreshes the pictures too.
 */
export const loadShopMenuTiles = cache(() =>
  composeShopMenuTiles({ listArtists: fetchPublicArtists, listCategories: fetchPublicCategories }),
);
