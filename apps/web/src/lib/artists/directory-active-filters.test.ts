import {
  type ArtistDirectoryFilterState,
  artistDirectoryClearFiltersHref,
  buildArtistDirectoryActiveFilterChips,
} from "@/lib/artists/directory-active-filters";
import { describe, expect, it } from "vitest";

const baseState: ArtistDirectoryFilterState = {
  canonicalPath: "/artists",
  searchParams: {},
  layoutView: "grid",
  nationalityIsLocked: false,
  decadeIsLocked: false,
  hasUpcoming: false,
  sort: "name_asc",
};

describe("buildArtistDirectoryActiveFilterChips", () => {
  it("returns chips for active query filters", () => {
    const chips = buildArtistDirectoryActiveFilterChips({
      ...baseState,
      q: "monet",
      hasUpcoming: true,
      sort: "popular",
    });

    expect(chips).toHaveLength(3);
    expect(chips[0]).toMatchObject({ key: "q", label: "Search: “monet”" });
    expect(chips[1]).toMatchObject({ key: "hasUpcoming", label: "Has works on sale" });
    expect(chips[2]).toMatchObject({ key: "sort", label: "Most lots" });
  });

  it("shows the active letter first and removing it keeps the other query params", () => {
    const chips = buildArtistDirectoryActiveFilterChips({
      ...baseState,
      canonicalPath: "/artists/letter/a",
      searchParams: { nationality: "French", sort: "popular", offset: "40" },
      letter: "a",
      sort: "popular",
    });
    expect(chips[0]).toMatchObject({ key: "letter", label: "Starts with A" });
    expect(chips[0]?.removeHref).toBe("/artists?nationality=French&sort=popular&view=grid");
  });

  it("labels the number and other buckets", () => {
    const label = (letter: string) =>
      buildArtistDirectoryActiveFilterChips({ ...baseState, letter })[0]?.label;
    expect(label("#")).toBe("Starts with a number");
    expect(label("other")).toBe("Other names");
  });

  it("ignores path-locked nationality and decade query params", () => {
    const chips = buildArtistDirectoryActiveFilterChips({
      ...baseState,
      nationalityFromQuery: "French",
      nationalityIsLocked: true,
      decadeFromQuery: "1880s",
      decadeIsLocked: true,
    });

    expect(chips).toEqual([]);
  });

  it("includes removable nationality and decade from query", () => {
    const chips = buildArtistDirectoryActiveFilterChips({
      ...baseState,
      nationalityFromQuery: "French",
      decadeFromQuery: "1880s",
    });

    expect(chips).toHaveLength(2);
    expect(chips[0]).toMatchObject({ key: "nationality", label: "French" });
    expect(chips[1]).toMatchObject({ key: "decade", label: "Born 1880s" });
  });
});

describe("artistDirectoryClearFiltersHref", () => {
  it("returns canonical path preserving view", () => {
    expect(artistDirectoryClearFiltersHref("/artists/featured", "list")).toBe(
      "/artists/featured?view=list",
    );
  });

  it("drops the letter page path so Clear all lands on /artists", () => {
    expect(artistDirectoryClearFiltersHref("/artists/letter/a", "list", "a")).toBe(
      "/artists?view=list",
    );
  });

  it("is unchanged when there is no letter", () => {
    expect(artistDirectoryClearFiltersHref("/artists", "grid")).toBe("/artists?view=grid");
  });
});

describe("letter chip", () => {
  it("removal goes to /artists and keeps other filters", () => {
    const chips = buildArtistDirectoryActiveFilterChips({
      ...baseState,
      canonicalPath: "/artists/letter/a",
      letter: "a",
      q: "monet",
      searchParams: { q: "monet" },
    });
    const letter = chips.find((c) => c.key === "letter");
    expect(letter?.removeHref).toContain("/artists?");
    expect(letter?.removeHref).toContain("q=monet");
    expect(letter?.removeHref).not.toContain("/letter/");
  });
});
