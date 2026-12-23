import { withResultsMenuAside } from "@/components/layout/results-menu-aside";
import { getMarketingMegaMenuSections } from "@/lib/marketing/mega-menu-catalog";
import type { MenuResultTile, MenuResults } from "@/lib/marketing/menu-results";
import { render, screen, within } from "@testing-library/react";
import { isValidElement } from "react";
import { describe, expect, it } from "vitest";

function tile(overrides: Partial<MenuResultTile> = {}): MenuResultTile {
  return {
    id: "r1",
    href: "/sales/furniture/r1",
    title: "Autumn Furniture Sale",
    picture: { kind: "work", src: "https://img.test/top.jpg" },
    line1: "Ended Thu 10 Dec",
    line2: "Top lot £8,750",
    ...overrides,
  };
}

const sections = () => getMarketingMegaMenuSections();
const resultsSection = (menu: MenuResults | null) =>
  withResultsMenuAside(sections(), menu).find((s) => s.id === "results");

describe("withResultsMenuAside", () => {
  it("leaves Results a plain link when there is nothing to show", () => {
    const base = sections();
    expect(withResultsMenuAside(base, null)).toBe(base);
    expect(withResultsMenuAside(base, { tiles: [] })).toBe(base);
    expect(base.find((s) => s.id === "results")?.linkHref).toBe("/results");
  });

  it("makes Results a menu: aside set, plain link dropped, both browse links kept", () => {
    const base = sections();
    const result = withResultsMenuAside(base, { tiles: [tile()] });
    const section = result.find((s) => s.id === "results");
    expect(isValidElement(section?.aside)).toBe(true);
    expect(section?.linkHref).toBeUndefined();
    expect(section?.items).toEqual([
      { href: "/results", label: "Sale results" },
      { href: "/results?view=lots", label: "Sold lots" },
    ]);
    for (const other of result.filter((s) => s.id !== "results")) {
      expect(other.aside).toBeUndefined();
      expect(other).toBe(base.find((s) => s.id === other.id));
    }
  });

  it("draws 'Latest results', the all results link, and one link per tile", () => {
    render(<div>{resultsSection({ tiles: [tile()] })?.aside}</div>);
    expect(screen.getByRole("heading", { name: "Latest results" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All results" })).toHaveAttribute("href", "/results");
    const link = screen.getByRole("link", { name: "Autumn Furniture Sale" });
    expect(link).toHaveAttribute("href", "/sales/furniture/r1");
    expect(link).toHaveAttribute("data-megamenu-link");
    expect(screen.getByText("Ended Thu 10 Dec")).toBeInTheDocument();
    expect(screen.getByText("Top lot £8,750")).toBeInTheDocument();
  });

  it("shows the ATG figure line and no live badge", () => {
    render(<div>{resultsSection({ tiles: [tile({ line2: "42 of 50 sold" })] })?.aside}</div>);
    expect(screen.getByText("42 of 50 sold")).toBeInTheDocument();
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
  });

  it("leaves out an empty second line", () => {
    render(<div>{resultsSection({ tiles: [tile({ line2: null })] })?.aside}</div>);
    const item = within(screen.getByRole("list")).getByRole("listitem");
    expect(
      within(item)
        .getAllByText(/./)
        .some((n) => n.textContent === "null"),
    ).toBe(false);
    expect(screen.getByText("Ended Thu 10 Dec")).toBeInTheDocument();
  });

  it("one tile: a single list item, heading and view-all kept", () => {
    render(<div>{resultsSection({ tiles: [tile()] })?.aside}</div>);
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "All results" })).toBeInTheDocument();
  });

  it("many: draws six and hides the extras from the narrow widths", () => {
    const tiles = Array.from({ length: 6 }, (_, i) => tile({ id: `r${i}`, title: `Sale ${i}` }));
    render(<div>{resultsSection({ tiles })?.aside}</div>);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(6);
    expect(items[3]?.className).not.toMatch(/hidden/);
    expect(items[5]?.className).toMatch(/hidden/);
  });

  it("long title: the full title stays in the link, clamped by CSS", () => {
    const title =
      "The Very Long Collection of Eighteenth-Century English Furniture and Works of Art";
    render(<div>{resultsSection({ tiles: [tile({ title })] })?.aside}</div>);
    expect(screen.getByRole("link", { name: title })).toBeInTheDocument();
  });

  it("missing picture: the hatch stands in, with no broken image", () => {
    const { container } = render(
      <div>
        {resultsSection({ tiles: [tile({ picture: { kind: "none", src: null } })] })?.aside}
      </div>,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[data-tile-picture]")).toBeNull();
  });

  it("a work sits on the mat; a cover fills the frame", () => {
    const { container, rerender } = render(<div>{resultsSection({ tiles: [tile()] })?.aside}</div>);
    expect(container.querySelector('[data-tile-picture="contain"]')).not.toBeNull();
    rerender(
      <div>
        {
          resultsSection({
            tiles: [
              tile({
                picture: {
                  kind: "cover",
                  src: "https://img.test/c.jpg",
                  focal: { x: 0.2, y: 0.4 },
                },
              }),
            ],
          })?.aside
        }
      </div>,
    );
    expect(container.querySelector('[data-tile-picture="cover"]')).not.toBeNull();
  });
});
