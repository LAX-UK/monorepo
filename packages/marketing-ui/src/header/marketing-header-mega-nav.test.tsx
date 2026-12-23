import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  MarketingHeaderMegaNav,
  type MarketingMegaNavSection,
} from "./marketing-header-mega-nav.js";

const SECTIONS: MarketingMegaNavSection[] = [
  {
    id: "artists",
    label: "Artists",
    viewAllHref: "/artists",
    viewAllLabel: "View all artists",
    items: [
      {
        href: "/artists/frida",
        label: "Frida Kahlo",
        media: { src: "https://cdn.example/frida.jpg", alt: "Portrait of Frida", caption: "Frida" },
      },
      {
        href: "/artists/pablo",
        label: "Pablo Picasso",
        media: { src: "https://cdn.example/pablo.jpg", alt: "Portrait of Pablo", caption: "Pablo" },
      },
    ],
  },
  {
    id: "artworks",
    label: "Artworks",
    items: [],
    columns: [
      {
        id: "type",
        title: "Type",
        items: [{ href: "/artworks?type=original", label: "Originals" }],
      },
      { id: "medium", title: "Medium", items: [{ href: "/paintings", label: "Paintings" }] },
    ],
  },
  { id: "hub", label: "Art Hub", items: [], linkHref: "/art-hub" },
];

function renderNav(activeId?: string) {
  render(
    <MarketingHeaderMegaNav
      sections={SECTIONS}
      isSectionActive={(section) => section.id === activeId}
      resetKey="/"
      logo={<span>Logo</span>}
      trailing={null}
    />,
  );
  return screen.getByRole("navigation", { name: "Primary" });
}

function panel() {
  return document.getElementById("site-header-megamenu") as HTMLElement;
}

describe("MarketingHeaderMegaNav", () => {
  it("renders link-only sections as plain links with no panel trigger", () => {
    const nav = renderNav("hub");
    const hub = within(nav).getByRole("link", { name: "Art Hub" });
    expect(hub).toHaveAttribute("href", "/art-hub");
    expect(hub).toHaveAttribute("aria-current", "page");
    expect(within(nav).queryByRole("button", { name: "Art Hub" })).toBeNull();
  });

  it("gives plain links the same vertical padding as chevron triggers so labels line up", () => {
    const nav = renderNav();
    const hub = within(nav).getByRole("link", { name: "Art Hub" });
    const trigger = within(nav).getAllByRole("button")[0] as HTMLElement;
    const classes = (el: HTMLElement) => el.className.split(/\s+/);
    // A top padding on only one of them pushes its label below the others (it was pt-2 on links).
    const topPadding = (el: HTMLElement) =>
      classes(el).filter((c) => /^(pt|py|p)-/.test(c) && !/^(pt|py|p)-0$/.test(c));
    expect(topPadding(hub)).toEqual([]);
    expect(topPadding(trigger)).toEqual([]);
    const bottom = (el: HTMLElement) => classes(el).filter((c) => /^pb-/.test(c));
    expect(bottom(hub)).toEqual(bottom(trigger));
  });

  it("shows the first item's featured media and follows the focused item", () => {
    const nav = renderNav();
    fireEvent.click(within(nav).getByRole("button", { name: "Artists" }));
    const shelf = within(panel());
    expect(shelf.getByText("Frida", { selector: "figcaption" })).toBeInTheDocument();

    fireEvent.focus(shelf.getByRole("link", { name: "Pablo Picasso" }));
    expect(shelf.getByText("Pablo", { selector: "figcaption" })).toBeInTheDocument();
    expect(shelf.getByRole("link", { name: "View all artists" })).toHaveAttribute(
      "href",
      "/artists",
    );
  });

  it("renders titled columns and opens them from the keyboard", async () => {
    const nav = renderNav();
    const trigger = within(nav).getByRole("button", { name: "Artworks" });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const shelf = within(panel());
    expect(shelf.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Type",
      "Medium",
    ]);
    const originals = shelf.getByRole("link", { name: "Originals" });
    await new Promise((resolve) => queueMicrotask(() => resolve(null)));
    expect(originals).toHaveFocus();

    fireEvent.keyDown(originals, { key: "ArrowDown" });
    expect(shelf.getByRole("link", { name: "Paintings" })).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("opens and closes the shelf with opacity and transform only, never its height (TCM-22)", () => {
    const nav = renderNav();
    const trigger = within(nav).getByRole("button", { name: "Artists" });
    expect(panel()).toHaveAttribute("data-open", "false");
    expect(panel()).toHaveAttribute("aria-hidden", "true");
    expect(panel()).toHaveAttribute("inert");
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(panel()).toHaveAttribute("data-open", "true");
    expect(panel()).not.toHaveAttribute("inert");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(panel()).toHaveAttribute("data-open", "false");

    const css = readFileSync(join(process.cwd(), "src/marketing-header.css"), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    const rule = (selector: string, from = css) => {
      const start = from.indexOf(`${selector} {`);
      expect(start).toBeGreaterThan(-1);
      return from.slice(start, from.indexOf("}", start));
    };
    expect(css).not.toMatch(/grid-template-rows/);
    const transition = rule(".header-megamenu").match(/transition:([^;]+);/)?.[1] ?? "";
    const moved = transition.split(/,(?![^(]*\))/).map((part) => part.trim().split(/\s+/)[0]);
    expect(moved).toEqual(["transform", "opacity"]);
    expect(rule('.header-megamenu[data-open="true"]')).toMatch(/opacity: 1;/);
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {\n  .header"));
    expect(rule(".header-megamenu", reduced)).toMatch(/transition: none;\s*transform: none;/);
  });
});
