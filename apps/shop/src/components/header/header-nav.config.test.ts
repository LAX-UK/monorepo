import { describe, expect, it } from "vitest";
import { buildShopPhoneMenuSections } from "./header-nav.config";

const artists = ["Emmett King", "Juno Frost", "Elias Moore"].map((name) => ({
  name,
  href: `/artists/${name.toLowerCase().replace(" ", "-")}`,
  imageUrl: "https://img.example/portrait.jpg",
}));

describe("buildShopPhoneMenuSections", () => {
  it("lists Editions, Artists and Merchandise only when it is on", () => {
    expect(buildShopPhoneMenuSections(false).map((section) => section.label)).toEqual([
      "Editions",
      "Artists",
    ]);
    expect(buildShopPhoneMenuSections(true).map((section) => section.label)).toEqual([
      "Editions",
      "Artists",
      "Merchandise",
    ]);
  });

  it("is names only: the browse links, then the categories, with a view-all link", () => {
    const [editions] = buildShopPhoneMenuSections(false, {
      artists: [],
      categories: [{ label: "Screenprints", href: "/categories/screenprints" }],
    });
    expect(editions?.items.map((item) => item.label)).toEqual([
      "All editions",
      "Available now",
      "All categories",
      "Screenprints",
    ]);
    expect(editions?.viewAllHref).toBe("/artworks");
    expect(editions?.columns).toBeUndefined();
    expect(editions?.aside).toBeUndefined();
  });

  it("lists the artists' names without pictures, or links straight to them below three", () => {
    const withArtists = buildShopPhoneMenuSections(false, { artists, categories: [] })[1];
    expect(withArtists?.linkHref).toBeUndefined();
    expect(withArtists?.items.map((item) => item.label)).toEqual([
      "Emmett King",
      "Juno Frost",
      "Elias Moore",
    ]);
    expect(withArtists?.items.every((item) => item.media === undefined)).toBe(true);
    expect(buildShopPhoneMenuSections(false, null)[1]?.linkHref).toBe("/artists");
  });
});
