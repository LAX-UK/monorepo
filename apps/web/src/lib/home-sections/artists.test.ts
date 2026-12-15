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

describe("buildHomeArtists", () => {
  it("prefers the featured work, else the artist's representative work, else the portrait", () => {
    const cards = buildHomeArtists([
      row("a", { featuredWorkImageUrl: "/upcoming-a.jpg", workImageUrl: "/other-a.jpg" }),
      row("b", { workImageUrl: "/unsold-b.jpg" }),
      row("c", {}),
      row("d", { featuredWorkImageUrl: "/sold-d.jpg" }),
    ]);
    expect(cards?.map((c) => c.workImageUrl)).toEqual([
      "/upcoming-a.jpg",
      "/unsold-b.jpg",
      null,
      "/sold-d.jpg",
    ]);
    expect(cards?.[2]?.portraitUrl).toBe("/portrait-c.jpg");
  });
});
