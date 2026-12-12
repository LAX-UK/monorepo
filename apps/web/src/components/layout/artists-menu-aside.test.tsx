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

  it("draws each picture as an img stacked over the artist's initials placeholder", () => {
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
    const pictures = [...container.querySelectorAll("img")];
    expect(pictures).toHaveLength(2);
    for (const picture of pictures) {
      expect(picture.getAttribute("src")).toMatch(/^\/_next\/image\?url=.+&w=384&q=75$/);
      expect(picture).toHaveAttribute("alt", "");
      expect(picture).toHaveAttribute("aria-hidden", "true");
      expect(picture).toHaveAttribute("loading", "lazy");
      expect(picture).toHaveAttribute("decoding", "async");
      expect(picture).toHaveClass("absolute", "inset-0");
    }
    expect(pictures[0]).toHaveClass("object-cover");
    expect(pictures[1]).toHaveClass("object-contain");
  });

  it("always renders the initials placeholder beneath the picture", () => {
    const artists = withArtistsMenuAside(sections(), [
      tile(),
      tile({
        id: "a2",
        name: "Hollis & Grey",
        picture: { source: "work", url: "https://img.test/work.jpg" },
      }),
    ]).find((s) => s.id === "artists");
    const { container } = render(<div>{artists?.aside}</div>);
    for (const [picture, initials] of [
      [container.querySelectorAll("img")[0], "IC"],
      [container.querySelectorAll("img")[1], "H&"],
    ] as const) {
      const parent = picture?.parentElement;
      const placeholder = [...(parent?.children ?? [])].find((el) =>
        el.textContent?.includes(initials),
      );
      expect(placeholder).toBeDefined();
      // Later siblings paint above earlier ones, so the img must follow the placeholder.
      const children = [...(parent?.children ?? [])];
      expect(children.indexOf(placeholder as Element)).toBeLessThan(
        children.indexOf(picture as Element),
      );
    }
  });

  it("shows the card's own initials placeholder when there is no picture", () => {
    const artists = withArtistsMenuAside(sections(), [
      tile({ picture: { source: "none", url: null } }),
    ]).find((s) => s.id === "artists");
    const { container } = render(<div>{artists?.aside}</div>);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("IC")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ines Calder" })).toBeInTheDocument();
  });

  it("falls back to the placeholder when the picture's address cannot be served", () => {
    const artists = withArtistsMenuAside(sections(), [
      tile({ picture: { source: "portrait", url: "uploads/pending/portrait.jpg" } }),
    ]).find((s) => s.id === "artists");
    const { container } = render(<div>{artists?.aside}</div>);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("IC")).toBeInTheDocument();
  });
});
