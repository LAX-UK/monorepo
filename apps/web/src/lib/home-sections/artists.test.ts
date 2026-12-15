import type { PublicArtistDirectoryRow } from "@auction/types";
import { describe, expect, it } from "vitest";
import { buildHomeArtists } from "./artists";

function row(id: string, over: Partial<PublicArtistDirectoryRow>): PublicArtistDirectoryRow {
  return {
    id,
    displayName: `Artist ${id}`,
    lotCount: 1,
    resultCount: 0,
    portraitUrl: `/portrait-${id}.jpg`,
    workImageUrl: null,
    featuredWorkImageUrl: null,
    ...over,
  } as PublicArtistDirectoryRow;
}

const featured = (id: string) => row(id, { featuredWorkImageUrl: `/work-${id}.jpg` });

describe("buildHomeArtists", () => {
  it("includes artists with a featured work and keeps their portrait", () => {
    const cards = buildHomeArtists([featured("a"), featured("b"), featured("c")]);
    expect(cards?.map((c) => c.workImageUrl)).toEqual([
      "/work-a.jpg",
      "/work-b.jpg",
      "/work-c.jpg",
    ]);
    expect(cards?.[0]?.portraitUrl).toBe("/portrait-a.jpg");
  });

  it("excludes an artist whose ended lots all went unsold", () => {
    const cards = buildHomeArtists([
      row("unsold", { lotCount: 0, resultCount: 5, workImageUrl: "/unsold.jpg" }),
      featured("a"),
      featured("b"),
      featured("c"),
    ]);
    expect(cards?.map((c) => c.id)).toEqual(["a", "b", "c"]);
  });

  it("excludes an artist with only a portrait and no work on sale or sold", () => {
    const cards = buildHomeArtists([
      row("portrait", { lotCount: 0, resultCount: 0 }),
      featured("a"),
      featured("b"),
      featured("c"),
    ]);
    expect(cards?.map((c) => c.id)).toEqual(["a", "b", "c"]);
  });

  it("shows at most four, in directory order", () => {
    const cards = buildHomeArtists(["a", "b", "c", "d", "e", "f"].map(featured));
    expect(cards?.map((c) => c.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("returns null below the minimum of three", () => {
    expect(
      buildHomeArtists([featured("a"), featured("b"), row("c", { resultCount: 3 })]),
    ).toBeNull();
    expect(buildHomeArtists([])).toBeNull();
  });
});
