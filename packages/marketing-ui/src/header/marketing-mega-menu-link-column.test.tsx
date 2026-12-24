import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingMegaMenuLinkColumn } from "./marketing-mega-menu-link-column.js";

const links = [
  { href: "/a", label: "First" },
  { href: "/b", label: "Second" },
];

describe("MarketingMegaMenuLinkColumn", () => {
  it("draws a heading over a list of links, in order", () => {
    render(<MarketingMegaMenuLinkColumn title="By department" links={links} />);
    expect(screen.getByRole("heading", { level: 3, name: "By department" })).toBeInTheDocument();
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(["First", "Second"]);
    expect(screen.getByRole("link", { name: "Second" })).toHaveAttribute("href", "/b");
  });

  it("names the list by its heading", () => {
    render(<MarketingMegaMenuLinkColumn title="By department" links={links} />);
    expect(screen.getByRole("list", { name: "By department" })).toBeInTheDocument();
  });

  it("marks every link as a menu link, so the panel closes and steps through it", () => {
    render(<MarketingMegaMenuLinkColumn title="Links" links={links} />);
    for (const link of screen.getAllByRole("link")) {
      expect(link.hasAttribute("data-megamenu-link")).toBe(true);
    }
  });

  it("takes the panel's Browse column width", () => {
    render(<MarketingMegaMenuLinkColumn title="Links" links={links} />);
    expect(screen.getByTestId("mega-menu-link-column")).toHaveClass("header-megamenu__browse");
  });

  it("reduced motion: the link's colour transition is switched off", () => {
    render(<MarketingMegaMenuLinkColumn title="Links" links={links} />);
    for (const link of screen.getAllByRole("link")) {
      expect(link.className).toContain("motion-reduce:transition-none");
    }
  });

  it("draws nothing with no links", () => {
    const { container } = render(<MarketingMegaMenuLinkColumn title="Links" links={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
