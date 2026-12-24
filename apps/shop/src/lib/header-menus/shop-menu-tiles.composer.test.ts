import type { PublicArtistList, PublicCategoryList } from "@auction/shop-contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { composeShopMenuTiles } from "./shop-menu-tiles.composer";

const artists = (n: number): PublicArtistList => ({
  items: Array.from({ length: n }, (_, i) => ({
    slug: `a${i}`,
    name: `Artist ${i}`,
    discipline: null,
    portraitUrl: null,
    artworkCount: 1,
  })),
});
const categories = (n: number): PublicCategoryList => ({
  items: Array.from({ length: n }, (_, i) => ({
    slug: `c${i}`,
    label: `Category ${i}`,
    imageUrl: null,
    artworkCount: 1,
  })),
});

afterEach(() => vi.useRealTimers());

describe("composeShopMenuTiles", () => {
  it("draws both menus from the catalogue", async () => {
    const tiles = await composeShopMenuTiles({
      listArtists: async () => artists(4),
      listCategories: async () => categories(3),
    });
    expect(tiles.editions).toHaveLength(3);
    expect(tiles.artists).toHaveLength(4);
  });

  it("falls back to artists by name when the featured placement is empty", async () => {
    const listArtists = vi.fn(async (input: { placement?: string }) =>
      input.placement ? artists(0) : artists(3),
    );
    const tiles = await composeShopMenuTiles({
      listArtists,
      listCategories: async () => categories(1),
    });
    expect(tiles.artists).toHaveLength(3);
    expect(listArtists).toHaveBeenCalledWith({ limit: 6, placement: "featured_artists" });
    expect(listArtists).toHaveBeenCalledWith({ limit: 6, sort: "nameAsc" });
  });

  it("leaves a failing menu plain and does not touch the other", async () => {
    const tiles = await composeShopMenuTiles({
      listArtists: async () => {
        throw new Error("shop-api down");
      },
      listCategories: async () => categories(2),
    });
    expect(tiles.artists).toBeNull();
    expect(tiles.editions).toHaveLength(2);
  });

  it("leaves a menu plain when it has nothing to show", async () => {
    const tiles = await composeShopMenuTiles({
      listArtists: async () => artists(2),
      listCategories: async () => categories(0),
    });
    expect(tiles).toEqual({ editions: null, artists: null });
  });

  it("gives up on a slow read after the timeout and keeps the fast one", async () => {
    vi.useFakeTimers();
    const pending = composeShopMenuTiles(
      {
        listArtists: () => new Promise<PublicArtistList>(() => {}),
        listCategories: async () => categories(2),
      },
      1200,
    );
    await vi.advanceTimersByTimeAsync(1200);
    const tiles = await pending;
    expect(tiles.artists).toBeNull();
    expect(tiles.editions).toHaveLength(2);
  });
});
