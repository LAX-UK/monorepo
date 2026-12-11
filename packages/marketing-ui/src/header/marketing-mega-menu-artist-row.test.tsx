import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  MarketingMegaMenuArtistRow,
  type MarketingMegaMenuArtistTile,
} from "./marketing-mega-menu-artist-row.js";

function tiles(count: number): MarketingMegaMenuArtistTile[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `a${index}`,
    href: `/artists/a${index}`,
    name: `Artist ${index}`,
    detail: index % 2 === 0 ? "Swiss, b. 1956" : null,
    work: <img src={`/w${index}.webp`} alt="" />,
  }));
}

function renderRow(count: number) {
  render(
    <MarketingMegaMenuArtistRow
      heading="Featured artists"
      viewAllHref="/artists/featured"
      viewAllLabel="View all featured"
      tiles={tiles(count)}
    />,
  );
  return within(screen.getByRole("list")).getAllByRole("listitem");
}

describe("MarketingMegaMenuArtistRow", () => {
  it("labels the list by its heading and puts 'View all featured' beside the heading", () => {
    renderRow(3);
    const list = screen.getByRole("list", { name: "Featured artists" });
    expect(within(list).getAllByRole("link")).toHaveLength(3);
    expect(screen.getByRole("heading", { level: 3, name: "Featured artists" })).toBeInTheDocument();
    const viewAll = screen.getByRole("link", { name: "View all featured" });
    expect(viewAll).toHaveAttribute("href", "/artists/featured");
    expect(viewAll.hasAttribute("data-megamenu-link")).toBe(true);
  });

  it("marks every tile link as a menu link, named by the artist", () => {
    renderRow(2);
    for (const link of within(screen.getByRole("list")).getAllByRole("link")) {
      expect(link.hasAttribute("data-megamenu-link")).toBe(true);
    }
    expect(screen.getByRole("link", { name: "Artist 0" })).toHaveAttribute("href", "/artists/a0");
    expect(screen.getByText("Swiss, b. 1956")).toBeInTheDocument();
  });

  it("draws up to six tiles and hides the fifth below 1280px and the sixth below 1440px", () => {
    const items = renderRow(8);
    expect(items).toHaveLength(6);
    for (const item of items.slice(0, 4)) expect(item).not.toHaveClass("hidden");
    expect(items[4]).toHaveClass("hidden", "min-[1280px]:block");
    expect(items[5]).toHaveClass("hidden", "min-[1440px]:block");
  });

  it("keeps fewer tiles at their normal size, left-aligned", () => {
    const items = renderRow(2);
    expect(items).toHaveLength(2);
    for (const item of items) expect(item).toHaveClass("shrink-0");
    const list = screen.getByRole("list");
    expect(list).toHaveClass("flex");
    expect(list).not.toHaveClass("justify-between", "justify-center");
  });
});
