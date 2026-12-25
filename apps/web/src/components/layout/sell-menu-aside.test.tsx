import { withSellMenuAside } from "@/components/layout/sell-menu-aside";
import { getMarketingMegaMenuSections } from "@/lib/marketing/mega-menu-catalog";
import { rewriteMegaMenuForGuest } from "@/lib/marketing/mega-menu-href-rewrite";
import type { MenuSellPromo } from "@/lib/marketing/menu-sell-promo";
import { sellIntakeHref } from "@/lib/marketing/sell-intake";
import { render, screen, within } from "@testing-library/react";
import { isValidElement } from "react";
import { describe, expect, it } from "vitest";

const promo: MenuSellPromo = {
  href: "/selling/new",
  title: "Start a submission",
  line: "Free valuation from our specialists",
  picture: { kind: "cover", src: "https://img.test/sell.jpg", focal: { x: 0.2, y: 0.4 } },
};

const sections = () => getMarketingMegaMenuSections();
const sell = (menu: MenuSellPromo | null) =>
  withSellMenuAside(sections(), menu).find((s) => s.id === "sell");

const allLabels = (section: { items: { label: string }[] } | undefined) =>
  section?.items.map((item) => item.label) ?? [];

describe("withSellMenuAside", () => {
  it("leaves Sell the plain list when there is no promo", () => {
    const base = sections();
    expect(withSellMenuAside(base, null)).toBe(base);
  });

  it("sets the aside on Sell only; the other sections are untouched", () => {
    const base = sections();
    const result = withSellMenuAside(base, promo);
    expect(isValidElement(result.find((s) => s.id === "sell")?.aside)).toBe(true);
    for (const other of result.filter((s) => s.id !== "sell")) {
      expect(other).toBe(base.find((s) => s.id === other.id));
    }
  });

  it("moves the ten links to the phone menu in their order, so the phone menu is unchanged", () => {
    const base = sections();
    const section = sell(promo);
    expect(section?.items).toEqual([]);
    expect(section?.featuredLinks?.map((link) => link.label)).toEqual(
      allLabels(base.find((s) => s.id === "sell")),
    );
    expect(section?.featuredLinks).toHaveLength(10);
  });

  it("gives the phone menu the plain dashboard addresses, not the sign-in redirects", () => {
    const guest = rewriteMegaMenuForGuest(sections());
    const start = guest
      .find((s) => s.id === "sell")
      ?.items.find((item) => item.label === "Start a submission");
    expect(start?.href).toMatch(/^\/login\?next=/);
    const section = withSellMenuAside(guest, promo).find((s) => s.id === "sell");
    expect(section?.featuredLinks?.find((link) => link.label === "Start a submission")?.href).toBe(
      sellIntakeHref(),
    );
  });

  it("draws 'Selling with us' and 'By department' columns, in order, none lost", () => {
    render(<div>{sell(promo)?.aside}</div>);
    const columns = screen.getAllByTestId("mega-menu-link-column");
    expect(columns).toHaveLength(2);
    expect(
      columns.map((column) => [
        within(column).getByRole("heading").textContent,
        within(column)
          .getAllByRole("link")
          .map((link) => link.textContent),
      ]),
    ).toEqual([
      [
        "Selling with us",
        ["Consignment guide", "What we accept", "Start a submission", "Private sales", "Selling"],
      ],
      [
        "By department",
        [
          "Watches & clocks",
          "Motor cars",
          "Prints & editions",
          "Estate collections",
          "Corporate collections",
        ],
      ],
    ]);
  });

  it("marks every link and the tile as menu links, columns first, so the keyboard walks them in order", () => {
    render(<div>{sell(promo)?.aside}</div>);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(11);
    for (const link of links) expect(link.hasAttribute("data-megamenu-link")).toBe(true);
    expect(links.at(-1)).toHaveAccessibleName("Start a submission");
    expect(links.at(-1)).toHaveAttribute("href", promo.href);
  });

  it("draws the promo as one tile: heading, one link named by its title, the line after it", () => {
    render(<div>{sell(promo)?.aside}</div>);
    expect(screen.getByRole("heading", { name: "Sell with us" })).toBeInTheDocument();
    const tile = screen.getByTestId("sell-menu-tile-row");
    expect(within(tile).getAllByRole("listitem")).toHaveLength(1);
    expect(within(tile).getByText("Free valuation from our specialists")).toBeInTheDocument();
    expect(within(tile).queryByText("Live")).not.toBeInTheDocument();
  });

  it("hides the picture from screen readers and fills the frame with the cover", () => {
    const { container } = render(<div>{sell(promo)?.aside}</div>);
    expect(container.querySelector('[data-tile-picture="cover"]')).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it("reduced motion: every transition or zoom on the panel has a motion-reduce rule", () => {
    const { container } = render(<div>{sell(promo)?.aside}</div>);
    const moving = [...container.querySelectorAll("[class]")].filter((el) =>
      /(^|\s)(transition|duration-|group-hover:scale|hover:scale)/.test(
        el.getAttribute("class") ?? "",
      ),
    );
    expect(moving.length).toBeGreaterThan(0);
    for (const el of moving) expect(el.getAttribute("class")).toMatch(/motion-reduce:/);
  });
});
