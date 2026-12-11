import { withArtistsMenuAside } from "@/components/layout/artists-menu-aside";
import { getMarketingMegaMenuSections } from "@/lib/marketing/mega-menu-catalog";
import type { MenuArtistTile } from "@/lib/marketing/menu-artists";
import { render, screen } from "@testing-library/react";
import { isValidElement } from "react";
import { describe, expect, it, vi } from "vitest";

const mediaImage = vi.fn();
vi.mock("@/components/ui/media-image", () => ({
  MediaImage: (props: Record<string, unknown>) => {
    mediaImage(props);
    return <span data-testid="picture" data-monogram={String(props.monogram)} />;
  },
}));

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

  it("gives every picture the artist's initials, for when the file fails", () => {
    mediaImage.mockClear();
    const artists = withArtistsMenuAside(sections(), [
      tile(),
      tile({
        id: "a2",
        name: "Hollis & Grey",
        picture: { source: "work", url: "https://img.test/work.jpg" },
      }),
    ]).find((s) => s.id === "artists");
    render(<div>{artists?.aside}</div>);
    expect(mediaImage.mock.calls.map(([props]) => props.monogram)).toEqual(["IC", "H&"]);
    expect(mediaImage.mock.calls.every(([props]) => props.alt === "")).toBe(true);
  });

  it("shows the hatched placeholder for an artist with no picture, with no image drawn", () => {
    mediaImage.mockClear();
    const artists = withArtistsMenuAside(sections(), [
      tile({ picture: { source: "none", url: null } }),
    ]).find((s) => s.id === "artists");
    render(<div>{artists?.aside}</div>);
    expect(mediaImage).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Ines Calder" })).toBeInTheDocument();
  });
});
