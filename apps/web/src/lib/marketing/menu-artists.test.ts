import type { PublicArtistDirectoryRow } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  MENU_ARTIST_LIMIT,
  menuArtistSubline,
  pickMenuArtistPicture,
  selectMenuArtists,
  toMenuArtistTile,
} from "./menu-artists";
import { directoryRow } from "./menu-artists.fixtures";

describe("pickMenuArtistPicture", () => {
  const all = {
    portraitUrl: "https://img/portrait.jpg",
    heroImageUrl: "https://img/hero.jpg",
    workImageUrl: "https://img/work.jpg",
  };

  it("prefers the portrait, then the hero picture, then a work picture", () => {
    expect(pickMenuArtistPicture(all)).toEqual({
      source: "portrait",
      url: "https://img/portrait.jpg",
    });
    expect(pickMenuArtistPicture({ ...all, portraitUrl: null })).toEqual({
      source: "hero",
      url: "https://img/hero.jpg",
    });
    expect(pickMenuArtistPicture({ ...all, portraitUrl: null, heroImageUrl: null })).toEqual({
      source: "work",
      url: "https://img/work.jpg",
    });
  });

  it("reports none when there is no picture, treating blank strings as missing", () => {
    expect(
      pickMenuArtistPicture({ portraitUrl: "  ", heroImageUrl: "", workImageUrl: null }),
    ).toEqual({ source: "none", url: null });
  });
});

describe("menuArtistSubline", () => {
  it("gives a living person's nationality and birth year", () => {
    expect(
      menuArtistSubline({
        kind: "artist",
        nationality: "Swiss",
        birthYear: "1956",
        deathYear: null,
      }),
    ).toBe("Swiss, b. 1956");
  });

  it("gives a historical person's nationality and life span", () => {
    expect(
      menuArtistSubline({
        kind: "designer",
        nationality: "Danish",
        birthYear: "1902",
        deathYear: "1979",
      }),
    ).toBe("Danish, 1902–1979");
  });

  it("gives an organisation its kind's label", () => {
    expect(
      menuArtistSubline({
        kind: "brand",
        nationality: "Swiss",
        birthYear: "1839",
        deathYear: null,
      }),
    ).toBe("Brand");
    expect(
      menuArtistSubline({ kind: "marque", nationality: null, birthYear: null, deathYear: null }),
    ).toBe("Marque");
  });

  it("falls back to the kind's label for a person with no facts, but not for an artist", () => {
    expect(
      menuArtistSubline({ kind: "maker", nationality: null, birthYear: null, deathYear: null }),
    ).toBe("Maker");
    expect(
      menuArtistSubline({ kind: "artist", nationality: null, birthYear: null, deathYear: null }),
    ).toBeNull();
  });

  it("uses only what is known", () => {
    expect(
      menuArtistSubline({
        kind: "artist",
        nationality: "British",
        birthYear: null,
        deathYear: null,
      }),
    ).toBe("British");
  });
});

describe("toMenuArtistTile", () => {
  it("builds the profile link, name, picture and line", () => {
    const tile = toMenuArtistTile(
      directoryRow("a1", {
        displayName: "Jane Doe",
        nationality: "British",
        birthYear: "1971",
        workImageUrl: "https://img/w.jpg",
      }),
    );
    expect(tile).toMatchObject({
      id: "a1",
      name: "Jane Doe",
      picture: { source: "work", url: "https://img/w.jpg" },
      subline: "British, b. 1971",
    });
    expect(tile.href).toContain("a1");
  });
});

describe("selectMenuArtists", () => {
  const withWork = (id: string, extra: Partial<PublicArtistDirectoryRow> = {}) =>
    directoryRow(id, { workImageUrl: `https://img/${id}.jpg`, ...extra });

  it("puts featured artists first, then the top-up, each in the order given", () => {
    const tiles = selectMenuArtists(
      [withWork("f1", { featured: true }), withWork("f2", { featured: true })],
      [withWork("u1"), withWork("u2")],
    );
    expect(tiles.map((t) => t.id)).toEqual(["f1", "f2", "u1", "u2"]);
  });

  it("tops up to six and no further", () => {
    const upcoming = Array.from({ length: 12 }, (_, i) => withWork(`u${i}`));
    const tiles = selectMenuArtists([withWork("f1", { featured: true })], upcoming);
    expect(tiles).toHaveLength(MENU_ARTIST_LIMIT);
    expect(tiles.map((t) => t.id)).toEqual(["f1", "u0", "u1", "u2", "u3", "u4"]);
  });

  it("does not top up past six featured artists", () => {
    const featured = Array.from({ length: 6 }, (_, i) => withWork(`f${i}`, { featured: true }));
    const tiles = selectMenuArtists(featured, [withWork("u1")]);
    expect(tiles.map((t) => t.id)).toEqual(["f0", "f1", "f2", "f3", "f4", "f5"]);
  });

  it("lists an artist once when they are both featured and upcoming", () => {
    const tiles = selectMenuArtists(
      [withWork("a", { featured: true })],
      [withWork("a"), withWork("b")],
    );
    expect(tiles.map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("keeps a featured artist with no picture but skips a picture-less top-up", () => {
    const tiles = selectMenuArtists(
      [directoryRow("f1", { featured: true })],
      [directoryRow("u1"), withWork("u2")],
    );
    expect(tiles.map((t) => [t.id, t.picture.source])).toEqual([
      ["f1", "none"],
      ["u2", "work"],
    ]);
  });

  it("includes every kind", () => {
    const tiles = selectMenuArtists(
      [],
      (["artist", "maker", "brand", "marque"] as const).map((kind) => withWork(kind, { kind })),
    );
    expect(tiles.map((t) => t.subline)).toEqual([null, "Maker", "Brand", "Marque"]);
  });

  it("returns nothing when there is nothing to show", () => {
    expect(selectMenuArtists([], [])).toEqual([]);
  });
});
