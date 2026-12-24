import type { RevalidatableShopTag } from "@/lib/revalidate/shop-cache-tags";
import { revalidateTag } from "next/cache";

export type ShopCacheRevalidator = { revalidateTag(tag: string): void };

const nextCache: ShopCacheRevalidator = { revalidateTag };

/** The one place lax shop drops cached catalogue reads after a write. */
export function revalidateShopCache(
  tags: readonly RevalidatableShopTag[],
  cache: ShopCacheRevalidator = nextCache,
): void {
  for (const tag of tags) cache.revalidateTag(tag);
}
