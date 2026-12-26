import type { RevalidatableShopTag } from "@/lib/revalidate/shop-cache-tags";
import { revalidateTag } from "next/cache";

export type ShopCacheRevalidator = { revalidateTag(tag: string): void };

// Next 16 needs a profile; `expire: 0` keeps the immediate expiry `revalidateTag(tag)` had in 15.
const nextCache: ShopCacheRevalidator = {
  revalidateTag: (tag) => revalidateTag(tag, { expire: 0 }),
};

/** The one place lax shop drops cached catalogue reads after a write. */
export function revalidateShopCache(
  tags: readonly RevalidatableShopTag[],
  cache: ShopCacheRevalidator = nextCache,
): void {
  for (const tag of tags) cache.revalidateTag(tag);
}
