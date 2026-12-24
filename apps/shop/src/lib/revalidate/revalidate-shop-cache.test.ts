import { describe, expect, it, vi } from "vitest";
import { revalidateShopCache } from "./revalidate-shop-cache";

describe("revalidateShopCache", () => {
  it("drops each tag it is given", () => {
    const cache = { revalidateTag: vi.fn() };
    revalidateShopCache(["shop:categories", "shop:artists"], cache);
    expect(cache.revalidateTag.mock.calls).toEqual([["shop:categories"], ["shop:artists"]]);
  });
});
