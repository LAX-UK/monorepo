/**
 * The tags lax shop's catalogue reads are cached under (`shopApiFetch` names every read
 * `shop:<resource>`). The header menus' categories and artists are read under these two.
 */
export const SHOP_CATEGORIES_CACHE_TAG = "shop:categories";
export const SHOP_ARTISTS_CACHE_TAG = "shop:artists";

/**
 * Tags a caller of `/api/revalidate` may purge. The catalogue-wide `shop:catalogue` tag stays
 * out, so a leaked secret cannot flush every catalogue cache (and so hammer shop-api) on demand.
 */
export const REVALIDATABLE_SHOP_TAGS = [SHOP_CATEGORIES_CACHE_TAG, SHOP_ARTISTS_CACHE_TAG] as const;

export type RevalidatableShopTag = (typeof REVALIDATABLE_SHOP_TAGS)[number];
