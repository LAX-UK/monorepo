import { describe, expect, it } from "vitest";
import { selectMenuArtistTiles, selectMenuCategoryTiles } from "./shop-menu-tiles";

const category = (slug: string, over: Record<string, unknown> = {}) => ({
  slug,
  label: slug.toUpperCase(),
  imageUrl: `https://img.example/${slug}.jpg`,
  artworkCount: 3,
  ...over,
});

const artist = (slug: string, over: Record<string, unknown> = {}) => ({
  slug,
  name: `Artist ${slug}`,
  discipline: "Printmaker",
  portraitUrl: `https://img.example/${slug}.jpg`,
  artworkCount: 2,
  ...over,
});

describe("selectMenuCategoryTiles", () => {
  it("keeps categories that hold an edition, without original works, in order, up to six", () => {
    const tiles = selectMenuCategoryTiles([
      category("a"),
      category("empty", { artworkCount: 0 }),
      category("originals"),
      ...["b", "c", "d", "e", "f", "g"].map((slug) => category(slug)),
    ]);
    expect(tiles.map((tile) => tile.id)).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(tiles[0]).toMatchObject({ title: "A", href: "/categories/a", line: null });
  });

  it("uses the cover picture, else the newest edition on the mat, else the hatch", () => {
    const [withCover, fallback, without] = selectMenuCategoryTiles(
      [category("a"), category("b", { imageUrl: null }), category("c", { imageUrl: null })],
      { a: "https://img.example/ignored.jpg", b: "https://img.example/edition-b.jpg" },
    );
    expect(withCover?.picture).toEqual({ kind: "cover", url: "https://img.example/a.jpg" });
    expect(fallback?.picture).toEqual({ kind: "work", url: "https://img.example/edition-b.jpg" });
    expect(without?.picture).toEqual({ kind: "none" });
  });

  it("gives no tiles when no category qualifies", () => {
    expect(selectMenuCategoryTiles([])).toEqual([]);
    expect(selectMenuCategoryTiles([category("a", { artworkCount: 0 })])).toEqual([]);
  });
});

describe("selectMenuArtistTiles", () => {
  const three = ["a", "b", "c"].map((slug) => artist(slug));

  it("picks the portrait, else the lead edition on the mat, else none", () => {
    const tiles = selectMenuArtistTiles([
      artist("a"),
      artist("b", { portraitUrl: null, leadImageUrl: "https://img.example/lead.jpg" }),
      artist("c", { portraitUrl: null, leadImageUrl: null }),
    ]);
    expect(tiles.map((tile) => tile.picture.kind)).toEqual(["cover", "work", "none"]);
    expect(tiles[0]).toMatchObject({ href: "/artists/a", title: "Artist a", line: "Printmaker" });
  });

  it("leaves out artists with no edition and caps the row at six", () => {
    const many = ["a", "b", "c", "d", "e", "f", "g"].map((slug) => artist(slug));
    expect(selectMenuArtistTiles([artist("x", { artworkCount: 0 }), ...many])).toHaveLength(6);
  });

  it("gives no tiles below three artists, so the entry stays a plain link", () => {
    expect(selectMenuArtistTiles(three.slice(0, 2))).toEqual([]);
    expect(selectMenuArtistTiles(three)).toHaveLength(3);
  });
});
