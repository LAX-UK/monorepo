import type {
  PublicArtistList,
  PublicArtworkList,
  PublicCategoryList,
} from "@auction/shop-contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ShopMenuCatalogueSources,
  readShopMenuCatalogue,
  toShopHeaderNav,
  toShopMenuTiles,
} from "./shop-menu-catalogue";

const artist = (slug: string, artworkCount = 1) => ({
  slug,
  name: `Artist ${slug}`,
  discipline: null,
  portraitUrl: null,
  artworkCount,
});
const artists = (n: number): PublicArtistList => ({
  items: Array.from({ length: n }, (_, i) => artist(`a${i}`)),
});
const category = (slug: string, over: Record<string, unknown> = {}) => ({
  slug,
  label: `Category ${slug}`,
  imageUrl: null,
  artworkCount: 1,
  ...over,
});
const categories = (n: number): PublicCategoryList => ({
  items: Array.from({ length: n }, (_, i) =>
    category(`c${i}`, { imageUrl: `https://i/c${i}.jpg` }),
  ),
});
const editions = (imageUrl: string | null): PublicArtworkList =>
  ({ items: [{ imageUrl }] }) as unknown as PublicArtworkList;

function sources(over: Partial<ShopMenuCatalogueSources> = {}): ShopMenuCatalogueSources {
  return {
    listArtists: async () => artists(4),
    listCategories: async () => categories(3),
    listCategoryEditions: async () => editions(null),
    ...over,
  };
}

afterEach(() => vi.useRealTimers());

describe("readShopMenuCatalogue", () => {
  it("reads each list once and returns them raw, with the one limit", async () => {
    const listArtists = vi.fn(async () => artists(4));
    const listCategories = vi.fn(async () => categories(3));
    const catalogue = await readShopMenuCatalogue(sources({ listArtists, listCategories }));
    expect(listArtists).toHaveBeenCalledTimes(1);
    expect(listArtists).toHaveBeenCalledWith({ limit: 6, placement: "featured_artists" });
    expect(listCategories).toHaveBeenCalledWith({ limit: 6 });
    expect(catalogue.artists).toHaveLength(4);
    expect(catalogue.categories).toHaveLength(3);
  });

  it("falls back to artists by name when the featured placement is empty", async () => {
    const listArtists = vi.fn(async (input: { placement?: string }) =>
      input.placement ? artists(0) : artists(3),
    );
    const catalogue = await readShopMenuCatalogue(sources({ listArtists }));
    expect(catalogue.artists).toHaveLength(3);
    expect(listArtists).toHaveBeenLastCalledWith({ limit: 6, sort: "nameAsc" });
  });

  it("reads the newest edition only for listed categories with no cover", async () => {
    const listCategoryEditions = vi.fn(async ({ categorySlug }: { categorySlug: string }) =>
      editions(`https://i/${categorySlug}-edition.jpg`),
    );
    const catalogue = await readShopMenuCatalogue(
      sources({
        listCategories: async () => ({
          items: [
            category("covered", { imageUrl: "https://i/cover.jpg" }),
            category("bare"),
            category("empty", { artworkCount: 0 }),
            category("originals", { label: "Original works" }),
          ],
        }),
        listCategoryEditions,
      }),
    );
    expect(listCategoryEditions.mock.calls).toEqual([[{ categorySlug: "bare", limit: 1 }]]);
    expect(catalogue.categoryPictures).toEqual({ bare: "https://i/bare-edition.jpg" });
  });

  it("leaves a category on the hatch when its picture read fails or finds nothing", async () => {
    const catalogue = await readShopMenuCatalogue(
      sources({
        listCategories: async () => ({ items: [category("a"), category("b")] }),
        listCategoryEditions: async ({ categorySlug }) => {
          if (categorySlug === "a") throw new Error("down");
          return editions(null);
        },
      }),
    );
    expect(catalogue.categoryPictures).toEqual({});
    expect(toShopMenuTiles(catalogue).editions?.map((tile) => tile.picture.kind)).toEqual([
      "none",
      "none",
    ]);
  });

  it("gives a failing list as null and does not touch the other", async () => {
    const catalogue = await readShopMenuCatalogue(
      sources({
        listArtists: async () => {
          throw new Error("shop-api down");
        },
      }),
    );
    expect(catalogue.artists).toBeNull();
    expect(catalogue.categories).toHaveLength(3);
  });

  it("gives up on a slow read after the budget and keeps the fast one", async () => {
    vi.useFakeTimers();
    const pending = readShopMenuCatalogue(
      sources({ listArtists: () => new Promise<PublicArtistList>(() => {}) }),
      1200,
    );
    await vi.advanceTimersByTimeAsync(1200);
    const catalogue = await pending;
    expect(catalogue.artists).toBeNull();
    expect(catalogue.categories).toHaveLength(3);
  });

  it("keeps the lists when only a fallback picture is slow", async () => {
    vi.useFakeTimers();
    const pending = readShopMenuCatalogue(
      sources({
        listCategories: async () => ({ items: [category("a"), category("b")] }),
        listCategoryEditions: ({ categorySlug }) =>
          categorySlug === "a"
            ? Promise.resolve(editions("https://i/a-edition.jpg"))
            : new Promise<PublicArtworkList>(() => {}),
      }),
      1200,
    );
    await vi.advanceTimersByTimeAsync(1200);
    const catalogue = await pending;
    expect(catalogue.artists).toHaveLength(4);
    expect(catalogue.categoryPictures).toEqual({ a: "https://i/a-edition.jpg" });
  });
});

describe("mapping the one catalogue", () => {
  const catalogue = {
    artists: [artist("emmett-king", 2), artist("no-editions", 0), artist("b"), artist("c")],
    categories: [
      category("screenprints", { label: "Screenprints", imageUrl: "https://i/s.jpg" }),
      category("empty", { artworkCount: 0 }),
      category("originals", { label: "Original works" }),
      category("etchings", { label: "Etchings" }),
    ],
    categoryPictures: { etchings: "https://i/etching-edition.jpg" },
  };

  it("maps the phone and desktop names from it, keeping only live editions", () => {
    expect(toShopHeaderNav(catalogue)).toEqual({
      artists: [
        { name: "Artist emmett-king", href: "/artists/emmett-king", imageUrl: null },
        { name: "Artist b", href: "/artists/b", imageUrl: null },
        { name: "Artist c", href: "/artists/c", imageUrl: null },
      ],
      categories: [
        { label: "Screenprints", href: "/categories/screenprints" },
        { label: "Etchings", href: "/categories/etchings" },
      ],
    });
  });

  it("maps the tiles from the same lists, a category without a cover on its edition picture", () => {
    const tiles = toShopMenuTiles(catalogue);
    expect(tiles.artists).toHaveLength(3);
    expect(tiles.editions?.map((tile) => [tile.id, tile.picture.kind])).toEqual([
      ["screenprints", "cover"],
      ["etchings", "work"],
    ]);
  });

  it("is plain (null) where a list is missing or has nothing to show", () => {
    expect(toShopHeaderNav({ ...catalogue, artists: null })).toBeNull();
    expect(toShopMenuTiles({ ...catalogue, artists: null, categories: [] })).toEqual({
      editions: null,
      artists: null,
    });
    expect(
      toShopMenuTiles({ ...catalogue, artists: catalogue.artists.slice(0, 3) }).artists,
    ).toBeNull();
  });
});
