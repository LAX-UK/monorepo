import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingMegaMenuTileRow } from "./marketing-mega-menu-tile-row.js";

function tiles(count: number) {
  return Array.from({ length: count }, (_, index) => (
    <a key={`tile-${index + 1}`} href={`/t/${index}`} data-megamenu-link="">
      Tile {index}
    </a>
  ));
}

function renderRow(count: number, headingId?: string) {
  render(
    <MarketingMegaMenuTileRow
      heading="Live now"
      viewAllHref="/sales"
      viewAllLabel="View live auctions"
      {...(headingId ? { headingId } : {})}
    >
      {tiles(count)}
    </MarketingMegaMenuTileRow>,
  );
  return within(screen.getByRole("list")).getAllByRole("listitem");
}

describe("MarketingMegaMenuTileRow", () => {
  it("labels the list by its h3 heading and puts the view-all link beside it, as a menu link", () => {
    renderRow(3);
    expect(screen.getByRole("heading", { level: 3, name: "Live now" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Live now" })).getAllByRole("link"),
    ).toHaveLength(3);
    const viewAll = screen.getByRole("link", { name: "View live auctions" });
    expect(viewAll).toHaveAttribute("href", "/sales");
    expect(viewAll.hasAttribute("data-megamenu-link")).toBe(true);
  });

  it("draws no view-all link when the row has nowhere to lead", () => {
    render(<MarketingMegaMenuTileRow heading="Departments">{tiles(2)}</MarketingMegaMenuTileRow>);
    expect(screen.getByRole("heading", { name: "Departments" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Departments" })).getAllByRole("link"),
    ).toHaveLength(2);
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("shows 4 tiles at 1024px, 5 at 1280px and 6 at 1440px, and draws no more than 6", () => {
    const items = renderRow(9);
    expect(items).toHaveLength(6);
    for (const item of items.slice(0, 4)) {
      expect(item).not.toHaveClass("hidden");
      expect(item).toHaveClass("shrink-0");
    }
    expect(items[4]).toHaveClass("hidden", "xl:block");
    expect(items[5]).toHaveClass("hidden", "min-[1440px]:block");
  });

  it("keeps fewer tiles left-aligned at their normal size", () => {
    const items = renderRow(2);
    expect(items).toHaveLength(2);
    expect(screen.getByRole("list")).not.toHaveClass("justify-between", "justify-center");
  });

  it("draws one tile at full size with its heading and view-all kept", () => {
    expect(renderRow(1)).toHaveLength(1);
    expect(screen.getByRole("link", { name: "View live auctions" })).toBeInTheDocument();
  });

  it("draws nothing for no tiles, for null children, or for false children", () => {
    for (const children of [[], null, false, [null, false]]) {
      const { container, unmount } = render(
        <MarketingMegaMenuTileRow heading="H" viewAllHref="/x" viewAllLabel="All">
          {children}
        </MarketingMegaMenuTileRow>,
      );
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("gives each row its own heading id, and lets a passed id win", () => {
    render(
      <div>
        {["Row 0", "Row 1"].map((heading) => (
          <MarketingMegaMenuTileRow
            key={heading}
            heading={heading}
            viewAllHref="/x"
            viewAllLabel="All"
          >
            {tiles(1)}
          </MarketingMegaMenuTileRow>
        ))}
        <MarketingMegaMenuTileRow
          heading="Row 2"
          viewAllHref="/x"
          viewAllLabel="All"
          headingId="custom-id"
        >
          {tiles(1)}
        </MarketingMegaMenuTileRow>
      </div>,
    );
    const ids = screen.getAllByRole("heading").map((heading) => heading.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids[2]).toBe("custom-id");
    expect(screen.getByRole("list", { name: "Row 2" })).toBeInTheDocument();
  });

  it("exposes a root test id that a wrapper can override", () => {
    render(
      <MarketingMegaMenuTileRow heading="H" viewAllHref="/x" viewAllLabel="All" testId="my-row">
        {tiles(1)}
      </MarketingMegaMenuTileRow>,
    );
    expect(screen.getByTestId("my-row")).toBeInTheDocument();
  });
});
