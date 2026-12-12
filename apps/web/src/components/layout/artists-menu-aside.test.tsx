import { withArtistsMenuAside } from "@/components/layout/artists-menu-aside";
import { getMarketingMegaMenuSections } from "@/lib/marketing/mega-menu-catalog";
import type { MenuArtistTile } from "@/lib/marketing/menu-artists";
import { render, screen } from "@testing-library/react";
import { isValidElement } from "react";
import { describe, expect, it } from "vitest";

function tile(overrides: Partial<MenuArtistTile> = {}): MenuArtistTile {
  return {
    id: "a1",
    name: "Ines Calder",
    href: "/artists/ines-calder",
    picture: { source: "portrait", url: "https://img.test/portrait.jpg" },
    subline: "British · b. 1971",
    ...overrides,
  };
}

const sections = () => getMarketingMegaMenuSections();

describe("withArtistsMenuAside", () => {
  it("leaves the sections as they are when there are no artists", () => {
    const base = sections();
    const result = withArtistsMenuAside(base, []);
    expect(result).toBe(base);
    expect(result.find((s) => s.id === "artists")?.aside).toBeUndefined();
  });

  it("puts the tiles on the Artists section only", () => {
    const result = withArtistsMenuAside(sections(), [tile()]);
    for (const section of result) {
      if (section.id === "artists") expect(isValidElement(section.aside)).toBe(true);
      else expect(section.aside).toBeUndefined();
    }
  });

  it("keeps the browse links unchanged", () => {
    const base = sections();
    const before = base.find((s) => s.id === "artists")?.items;
    const after = withArtistsMenuAside(base, [tile()]).find((s) => s.id === "artists")?.items;
    expect(after).toEqual(before);
  });

  it("draws a link per artist under a featured heading, each marked as a menu link", () => {
    const artists = withArtistsMenuAside(sections(), [
      tile(),
      tile({ id: "a2", name: "Hollis & Grey", href: "/artists/hollis-grey", subline: "Brand" }),
    ]).find((s) => s.id === "artists");
    render(<div>{artists?.aside}</div>);
    expect(screen.getByRole("heading", { name: "Featured artists" })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Hollis & Grey" });
    expect(link).toHaveAttribute("href", "/artists/hollis-grey");
    expect(link).toHaveAttribute("data-megamenu-link");
    expect(screen.getByRole("link", { name: "View all featured" })).toHaveAttribute(
      "href",
      "/artists/featured",
    );
    expect(screen.getByText("Brand")).toBeInTheDocument();
  });

  it("stacks a portrait over the initials placeholder and sets a work on the mat alone", () => {
    const artists = withArtistsMenuAside(sections(), [
      tile(),
      tile({
        id: "a2",
        name: "Hollis & Grey",
        picture: { source: "work", url: "https://img.test/work.jpg" },
      }),
    ]).find((s) => s.id === "artists");
    const { container } = render(<div>{artists?.aside}</div>);
    expect(container.querySelector("object")).toBeNull();
    // A background, not an <img>, so a failed picture never shows a broken-image icon.
    expect(container.querySelector("img")).toBeNull();
    const pictures = [...container.querySelectorAll<HTMLElement>("[data-tile-picture]")];
    expect(pictures).toHaveLength(2);
    for (const picture of pictures) {
      expect(picture.style.backgroundImage).toMatch(
        /^url\("?\/_next\/image\?url=.+&w=384&q=75"?\)$/,
      );
      expect(picture).toHaveAttribute("aria-hidden", "true");
      expect(picture).toHaveClass("absolute", "inset-0", "bg-center", "bg-no-repeat");
    }
    const [portrait, work] = pictures;
    expect(portrait).toHaveClass("bg-cover");
    expect(work).toHaveClass("bg-contain");

    // The portrait's placeholder comes first, so the picture paints over it.
    const portraitPlate = screen.getByRole("img", { hidden: true, name: /Ines Calder/ });
    expect(portraitPlate.nextElementSibling).toBe(portrait);
    // A work has no placeholder beneath it, so the mat shows around it.
    expect(screen.queryByRole("img", { hidden: true, name: /Hollis & Grey/ })).toBeNull();
    expect(work?.previousElementSibling).toBeNull();
  });

  it("shows the card's own initials placeholder when there is no picture", () => {
    const artists = withArtistsMenuAside(sections(), [
      tile({ picture: { source: "none", url: null } }),
    ]).find((s) => s.id === "artists");
    const { container } = render(<div>{artists?.aside}</div>);
    expect(container.querySelector("[data-tile-picture]")).toBeNull();
    expect(screen.getByText("IC")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ines Calder" })).toBeInTheDocument();
  });

  it("falls back to the placeholder when the picture's address cannot be served", () => {
    const artists = withArtistsMenuAside(sections(), [
      tile({ picture: { source: "portrait", url: "uploads/pending/portrait.jpg" } }),
    ]).find((s) => s.id === "artists");
    const { container } = render(<div>{artists?.aside}</div>);
    expect(container.querySelector("[data-tile-picture]")).toBeNull();
    expect(screen.getByText("IC")).toBeInTheDocument();
  });
});
