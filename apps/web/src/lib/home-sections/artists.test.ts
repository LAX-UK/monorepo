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
  it("shows the featured work, never the directory's fallback work, so the portrait is used instead", () => {
    const cards = buildHomeArtists([
      row("a", { featuredWorkImageUrl: "/upcoming-a.jpg", workImageUrl: "/other-a.jpg" }),
      row("b", { workImageUrl: "/unsold-b.jpg" }),
      row("c", {}),
      row("d", { featuredWorkImageUrl: "/sold-d.jpg" }),
    ]);
    expect(cards?.map((c) => c.workImageUrl)).toEqual([
      "/upcoming-a.jpg",
      null,
      null,
      "/sold-d.jpg",
    ]);
    expect(cards?.[1]?.portraitUrl).toBe("/portrait-b.jpg");
  });
});
