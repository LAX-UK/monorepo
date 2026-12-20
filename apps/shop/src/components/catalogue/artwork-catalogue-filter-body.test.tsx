import { readFileSync } from "node:fs";
import path from "node:path";
/** @vitest-environment jsdom */
import { ArtworkCatalogueFilterBody } from "@/components/catalogue/artwork-catalogue-filter-body";
import type { CatalogueFilterRailVm } from "@/lib/catalogue/catalogue-filter-groups";
import type { CatalogueSortVm } from "@/lib/catalogue/catalogue-sort";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    scroll: _scroll,
    ...rest
  }: { href: string; children: React.ReactNode; scroll?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));

const rail = {
  availability: { checked: false, href: "/artworks?available=1" },
  groups: [
    {
      key: "artist",
      title: "Artist",
      options: [
        {
          value: "mara",
          label: "Mara Ellison",
          count: 12,
          active: false,
          href: "/artworks?artist=mara",
        },
        { value: "flora", label: "Flora Powers", count: 3, active: true, href: "/artworks" },
        {
          value: "none",
          label: "Nobody Yet",
          count: 0,
          active: false,
          href: "/artworks?artist=none",
        },
        { value: "late", label: "Late Arrival", count: 0, active: true, href: "/artworks" },
      ],
    },
  ],
} as unknown as CatalogueFilterRailVm;

const sort = {
  current: { value: "newest", label: "Newest", href: "/artworks" },
  options: [
    { value: "newest", label: "Newest", href: "/artworks" },
    { value: "price_asc", label: "Price low to high", href: "/artworks?sort=price_asc" },
  ],
} as unknown as CatalogueSortVm;

function renderRail(props: Partial<Parameters<typeof ArtworkCatalogueFilterBody>[0]> = {}) {
  return render(<ArtworkCatalogueFilterBody rail={rail} onNavigate={vi.fn()} {...props} />);
}

describe("ArtworkCatalogueFilterBody", () => {
  afterEach(cleanup);

  it("draws each option as a checkbox row that is a real link to the filtered address", () => {
    renderRail();
    const group = screen.getByRole("group", { name: "Artist" });
    const mara = within(group).getByRole("checkbox", { name: /^Mara Ellison\s*,\s*12$/ });
    expect(mara.tagName).toBe("A");
    expect(mara.getAttribute("href")).toBe("/artworks?artist=mara");
    expect(mara.getAttribute("aria-checked")).toBe("false");
  });

  it("shows an applied option as checked, and choosing it takes it off", () => {
    renderRail();
    const flora = screen.getByRole("checkbox", { name: /^Flora Powers\s*,\s*3$/ });
    expect(flora.getAttribute("aria-checked")).toBe("true");
    expect(flora.getAttribute("href")).toBe("/artworks");
  });

  it("dims an option that would give nothing and gives it no address, unless it is applied", () => {
    renderRail();
    const empty = screen.getByRole("checkbox", { name: /^Nobody Yet\s*,\s*0$/ });
    expect(empty.getAttribute("aria-disabled")).toBe("true");
    expect(empty.hasAttribute("href")).toBe(false);
    // An applied filter that now gives nothing can still be taken off.
    const applied = screen.getByRole("checkbox", { name: /^Late Arrival\s*,\s*0$/ });
    expect(applied.getAttribute("aria-checked")).toBe("true");
    expect(applied.getAttribute("href")).toBe("/artworks");
  });

  it("keeps the Available only switch above the groups", () => {
    renderRail();
    expect(screen.getByRole("switch", { name: "Available only" })).toBeTruthy();
  });

  it("offers sort as links in the phone sheet, and the chosen one cannot be taken off", () => {
    renderRail({ sort });
    const group = screen.getByRole("group", { name: "Sort" });
    expect(within(group).queryByRole("radio")).toBeNull();
    const newest = within(group).getByRole("link", { name: "Newest" });
    expect(newest.getAttribute("aria-current")).toBe("true");
    expect(newest.getAttribute("href")).toBe("/artworks");
    expect(
      within(group).getByRole("link", { name: "Price low to high" }).getAttribute("href"),
    ).toBe("/artworks?sort=price_asc");
  });

  it("leaves out the sort group where sort sits above the results", () => {
    renderRail();
    expect(screen.queryByRole("group", { name: "Sort" })).toBeNull();
  });

  it("renders every option with results as a real <a href> in the server HTML", () => {
    const html = renderToStaticMarkup(
      <ArtworkCatalogueFilterBody rail={rail} sort={sort} onNavigate={vi.fn()} />,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const links = (selector: string) =>
      [...doc.querySelectorAll<HTMLAnchorElement>(selector)].map((a) => [
        a.getAttribute("aria-label") ?? a.textContent,
        a.getAttribute("href"),
      ]);
    // One link per option that has results or is applied; only "Nobody Yet" (0, not applied) is not.
    expect(links('a[role="checkbox"]')).toEqual([
      ["Mara Ellison, 12", "/artworks?artist=mara"],
      ["Flora Powers, 3", "/artworks"],
      ["Late Arrival, 0", "/artworks"],
    ]);
    expect(doc.querySelectorAll('[role="checkbox"]:not(a)')).toHaveLength(1);
    expect(links("fieldset a:not([role])")).toEqual([
      ["Newest", "/artworks"],
      ["Price low to high", "/artworks?sort=price_asc"],
    ]);
  });

  it("titles each section as an h3, and a section closes and reopens", () => {
    const { container } = renderRail({ sort });
    const titles = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(titles).toEqual(["Sort", "Artist"]);

    const sections = container.querySelectorAll<HTMLDetailsElement>("details");
    expect(sections).toHaveLength(2);
    const artist = sections[1] as HTMLDetailsElement;
    expect(artist.hasAttribute("open")).toBe(true);
    const summary = artist.querySelector("summary") as HTMLElement;
    summary.click();
    artist.open = false;
    fireEvent(artist, new Event("toggle"));
    expect(artist.hasAttribute("open")).toBe(false);
    artist.open = true;
    fireEvent(artist, new Event("toggle"));
    expect(artist.hasAttribute("open")).toBe(true);
    // Sibling untouched.
    expect(sections[0]?.hasAttribute("open")).toBe(true);
  });

  it("keeps a closed section closed when the rail or pending changes", () => {
    const { container, rerender } = renderRail({ sort });
    const artist = container.querySelectorAll<HTMLDetailsElement>(
      "details",
    )[1] as HTMLDetailsElement;
    artist.open = false;
    fireEvent(artist, new Event("toggle"));
    expect(artist.hasAttribute("open")).toBe(false);

    const next = {
      ...rail,
      groups: [
        {
          ...rail.groups[0],
          options: [{ value: "mara", label: "Mara Ellison", count: 11, active: true, href: "/a" }],
        },
      ],
    } as unknown as CatalogueFilterRailVm;
    rerender(<ArtworkCatalogueFilterBody rail={next} sort={sort} onNavigate={vi.fn()} pending />);
    const after = container.querySelectorAll<HTMLDetailsElement>("details");
    expect(after[1]).toBe(artist);
    expect(after[1]?.hasAttribute("open")).toBe(false);
    expect(after[0]?.hasAttribute("open")).toBe(true);
  });

  it("keeps facet titles at the shop's semibold (600), not the kit's medium", () => {
    const css = readFileSync(path.join(process.cwd(), "src/app/catalogue.css"), "utf8");
    expect(css).toMatch(
      /\.shop-filter-rail \[data-slot="disclosure-summary"\]\s*\{[^}]*font-weight:\s*600;/,
    );
    const { container } = renderRail({ sort });
    expect(container.querySelector(".shop-filter-rail")).not.toBeNull();
    expect(
      container.querySelectorAll('.shop-filter-rail [data-slot="disclosure-summary"]'),
    ).toHaveLength(2);
  });
});
