import { withAuctionsMenuAside } from "@/components/layout/auctions-menu-aside";
import {
  VISITOR_ALERTS_HREF,
  getMarketingMegaMenuSections,
} from "@/lib/marketing/mega-menu-catalog";
import type { MenuAuctionTile, MenuAuctions } from "@/lib/marketing/menu-auctions";
import { LiveBadge } from "@auction/ui/components/live-badge";
import { render, screen, within } from "@testing-library/react";
import { isValidElement } from "react";
import { describe, expect, it } from "vitest";

function tile(overrides: Partial<MenuAuctionTile> = {}): MenuAuctionTile {
  return {
    id: "s1",
    href: "/sales/old-masters/s1",
    title: "Old Masters and British Pictures",
    picture: { kind: "cover", src: "https://img.test/cover.jpg", focal: { x: 0.25, y: 0.6 } },
    isLive: false,
    line1: "Opens Sat 19 Dec, 11:00 GMT",
    line2: "Paintings · Online",
    ...overrides,
  };
}

const liveTile = (overrides: Partial<MenuAuctionTile> = {}) =>
  tile({
    id: "l1",
    href: "/sales/watches/l1",
    title: "Watches and Clocks",
    isLive: true,
    line1: "Closes today, 14:10 GMT",
    line2: "Watches & clocks · Online",
    ...overrides,
  });

const sections = () => getMarketingMegaMenuSections();
const auctionsAside = (menu: MenuAuctions | null) =>
  withAuctionsMenuAside(sections(), menu).find((s) => s.id === "auctions")?.aside;

describe("withAuctionsMenuAside", () => {
  it("leaves the sections as they are when there is nothing to show", () => {
    const base = sections();
    expect(withAuctionsMenuAside(base, null)).toBe(base);
    expect(withAuctionsMenuAside(base, { kind: "live", tiles: [] })).toBe(base);
  });

  it("puts the tiles on the Auctions section only and keeps its links", () => {
    const base = sections();
    const result = withAuctionsMenuAside(base, { kind: "coming-up", tiles: [tile()] });
    for (const section of result) {
      if (section.id === "auctions") expect(isValidElement(section.aside)).toBe(true);
      else expect(section.aside).toBeUndefined();
    }
    expect(result.find((s) => s.id === "auctions")?.items).toEqual(
      base.find((s) => s.id === "auctions")?.items,
    );
  });

  it("live only: 'Live now' heading, a Live badge once per sale, view live auctions", () => {
    render(<div>{auctionsAside({ kind: "live", tiles: [liveTile()] })}</div>);
    expect(screen.getByRole("heading", { name: "Live now" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View live auctions" })).toHaveAttribute(
      "href",
      "/sales?tab=live",
    );
    const link = screen.getByRole("link", { name: "Watches and Clocks" });
    expect(link).toHaveAttribute("href", "/sales/watches/l1");
    expect(link).toHaveAttribute("data-megamenu-link");
    expect(screen.getAllByText("Live")).toHaveLength(1);
    expect(screen.getByText("today, 14:10 GMT")).toBeInTheDocument();
    expect(screen.getByText("Watches & clocks · Online")).toBeInTheDocument();
  });

  it("mixed: live first with its badge, coming-up tiles without one, calendar link", () => {
    render(<div>{auctionsAside({ kind: "mixed", tiles: [liveTile(), tile()] })}</div>);
    expect(screen.getByRole("heading", { name: "Live and coming up" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Auction calendar" })).toHaveAttribute(
      "href",
      "/sales",
    );
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0] as HTMLElement).getByText("Live")).toBeInTheDocument();
    expect(within(items[1] as HTMLElement).queryByText("Live")).toBeNull();
    expect(screen.getAllByText("Live")).toHaveLength(1);
  });

  it("coming up: 'Coming up' heading, dates and department, no badge", () => {
    render(<div>{auctionsAside({ kind: "coming-up", tiles: [tile()] })}</div>);
    expect(screen.getByRole("heading", { name: "Coming up" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Auction calendar" })).toHaveAttribute(
      "href",
      "/sales",
    );
    expect(screen.getByText("Sat 19 Dec, 11:00 GMT")).toBeInTheDocument();
    expect(screen.getByText("Paintings · Online")).toBeInTheDocument();
    expect(screen.queryByText("Live")).toBeNull();
  });

  it("departments: heading, name-only tiles linking to the department pages, the quiet line", () => {
    const { container } = render(
      <div>
        {auctionsAside({
          kind: "departments",
          tiles: [
            tile({
              id: "d1",
              href: "/departments/paintings",
              title: "Paintings",
              isLive: false,
              line1: "",
              line2: null,
            }),
            tile({
              id: "d2",
              href: "/departments/watches-clocks",
              title: "Watches & clocks",
              isLive: false,
              line1: "",
              line2: null,
            }),
          ],
        })}
      </div>,
    );
    expect(screen.getByRole("heading", { name: "Departments" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Paintings" })).toHaveAttribute(
      "href",
      "/departments/paintings",
    );
    expect(screen.getByRole("link", { name: "Watches & clocks" })).toHaveAttribute(
      "href",
      "/departments/watches-clocks",
    );
    // No index page exists, so there is no view-all link; no empty line under a tile either.
    expect(screen.queryByRole("link", { name: "All departments" })).toBeNull();
    expect(screen.queryByTestId("auctions-menu-line-1")).toBeNull();
    expect(container.querySelectorAll("p")).toHaveLength(1);
    expect(screen.queryByText("Live")).toBeNull();
    const quiet = screen.getByTestId("auctions-menu-quiet-line");
    expect(quiet).toHaveTextContent("No sales open right now.");
    expect(quiet).toHaveClass("text-on-surface-variant");
    expect(within(quiet).getByRole("link", { name: "Get auction alerts" })).toHaveAttribute(
      "href",
      VISITOR_ALERTS_HREF,
    );
  });

  it("the quiet line's link is the menu's Auction alerts link, and sale rows have no quiet line", () => {
    const alerts = sections()
      .find((s) => s.id === "auctions")
      ?.items.find((item) => item.label === "Auction alerts");
    expect(alerts?.href).toBe(VISITOR_ALERTS_HREF);
    render(<div>{auctionsAside({ kind: "coming-up", tiles: [tile()] })}</div>);
    expect(screen.queryByTestId("auctions-menu-quiet-line")).toBeNull();
  });

  it("never offers results", () => {
    render(<div>{auctionsAside({ kind: "live", tiles: [liveTile()] })}</div>);
    expect(screen.queryByText(/results/i)).toBeNull();
  });

  it("draws a cover over the hatch at its focal point and a lot whole on the mat", () => {
    const { container } = render(
      <div>
        {auctionsAside({
          kind: "coming-up",
          tiles: [
            tile(),
            tile({
              id: "s2",
              title: "Coins",
              picture: { kind: "work", src: "https://img.test/lot.jpg" },
            }),
          ],
        })}
      </div>,
    );
    expect(container.querySelector("img")).toBeNull();
    const [cover, work] = [...container.querySelectorAll<HTMLElement>("[data-tile-picture]")];
    expect(cover).toHaveClass("bg-cover");
    expect(cover?.style.backgroundPosition).toBe("25% 60%");
    expect(cover?.style.backgroundImage).toMatch(/\/_next\/image\?url=.+&w=384&q=75/);
    expect(work).toHaveClass("bg-contain");
    expect(cover).toHaveAttribute("aria-hidden", "true");
  });

  it("draws the hatched placeholder when a sale has no picture or its address cannot be served", () => {
    const { container } = render(
      <div>
        {auctionsAside({
          kind: "coming-up",
          tiles: [
            tile({ picture: { kind: "none", src: null } }),
            tile({
              id: "s2",
              title: "Coins",
              picture: { kind: "cover", src: "uploads/pending/c.jpg", focal: { x: 0.5, y: 0.5 } },
            }),
          ],
        })}
      </div>,
    );
    expect(container.querySelector("[data-tile-picture]")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });

  it("draws at most six tiles", () => {
    const tiles = Array.from({ length: 8 }, (_, i) => tile({ id: `s${i}`, title: `Sale ${i}` }));
    render(<div>{auctionsAside({ kind: "coming-up", tiles })}</div>);
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
  });

  it("draws the Live tag exactly as the shared LiveBadge does, without importing it", () => {
    const shared = render(<LiveBadge />).container.innerHTML;
    const { container } = render(<div>{auctionsAside({ kind: "live", tiles: [liveTile()] })}</div>);
    expect(container.innerHTML).toContain(shared);
  });

  it("never cuts line 1: no truncating class, the time is one unbreakable run", () => {
    const { container } = render(
      <div>
        {auctionsAside({
          kind: "mixed",
          tiles: [liveTile({ line1: "Closes Sat 19 Dec, 18:00 GMT" }), tile()],
        })}
      </div>,
    );
    const lines = screen.getAllByTestId("auctions-menu-line-1");
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(line.className).toContain("flex-wrap");
      for (const el of [line, ...line.querySelectorAll("*")]) {
        expect(el.className).not.toMatch(/truncate|line-clamp|text-ellipsis|overflow-hidden/);
      }
    }
    expect(screen.getByText("Sat 19 Dec, 18:00 GMT")).toHaveClass("whitespace-nowrap");
    expect(screen.getByText("Sat 19 Dec, 11:00 GMT")).toHaveClass("whitespace-nowrap");
    expect(container.querySelector("[title]")).toBeNull();
  });

  it("renders the Live badge and the time together in one line-1 block", () => {
    render(<div>{auctionsAside({ kind: "live", tiles: [liveTile()] })}</div>);
    const line = screen.getByTestId("auctions-menu-line-1");
    expect(within(line).getByText("Live")).toBeInTheDocument();
    expect(within(line).getByText("Closes")).toBeInTheDocument();
    expect(within(line).getByText("today, 14:10 GMT")).toBeInTheDocument();
  });
});
