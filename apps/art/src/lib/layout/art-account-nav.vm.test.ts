import { describe, expect, it } from "vitest";
import {
  ART_ACCOUNT_LINKS,
  artAccountDisplayName,
  artAccountInitials,
  buildArtAccountMenuItems,
  buildArtMobileAccountLinks,
} from "./art-account-nav.vm.js";

describe("art account navigation view model", () => {
  it("lists lax art's own pages only, never the collection, for the desktop menu", () => {
    expect(ART_ACCOUNT_LINKS.map((link) => link.label)).toEqual(["Enquiries", "Favourites"]);
  });

  it("gives the shared account menu the overview, then lax art's own pages", () => {
    expect(buildArtAccountMenuItems("/account")).toEqual([
      { href: "/account", label: "My account" },
      { href: "/account/enquiries", label: "Enquiries" },
      { href: "/account/favourites", label: "Favourites" },
    ]);
  });

  it("puts My account first in the drawer list", () => {
    expect(buildArtMobileAccountLinks("/account", "/").map((link) => link.label)).toEqual([
      "My account",
      "Enquiries",
      "Favourites",
    ]);
  });

  it.each([
    ["/account", ["My account"]],
    ["/account/favourites", ["Favourites"]],
    ["/account/enquiries/abc", ["Enquiries"]],
    ["/account/payouts", []],
    ["/artworks", []],
  ] as const)("marks %s as current: %j", (pathname, expected) => {
    const current = buildArtMobileAccountLinks("/account", pathname)
      .filter((link) => link.current)
      .map((link) => link.label);
    expect(current).toEqual(expected);
  });

  it.each([
    ["Ada Lovelace", "ada@example.com", "AL"],
    ["  cher  ", "cher@example.com", "C"],
    ["Mary Ann Evans", "", "ME"],
    ["", "zoe@example.com", "Z"],
    ["", "", "?"],
  ] as const)("derives initials from %j / %j", (displayName, email, expected) => {
    expect(artAccountInitials(displayName, email)).toBe(expected);
  });

  it("falls back to a neutral label when the profile has no name", () => {
    expect(artAccountDisplayName("  ")).toBe("Signed in");
    expect(artAccountDisplayName(" Ada ")).toBe("Ada");
  });
});
