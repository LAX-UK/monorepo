import { PlainLink } from "@auction/ui/lax";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  type LiveSale,
  LiveSaleBanner,
  busiestFirst,
  formatLiveCountdown,
  liveSaleFigures,
  liveSaleStatus,
} from "./live-sale-banner.js";

const NOW = new Date("2026-12-21T14:00:00Z");
const at = (minutes: number, seconds = 0) =>
  new Date(NOW.getTime() + (minutes * 60 + seconds) * 1000).toISOString();

const sale = (over: Partial<LiveSale> = {}): LiveSale => ({
  id: "1",
  title: "Fine Wine",
  department: "Wine",
  cover: null,
  firstLotClosesAt: at(3 * 60 + 28),
  bids: 412,
  bidders: 96,
  ...over,
});

async function axeViolations(container: HTMLElement) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => v.id);
}

describe("live sale wording", () => {
  it("counts hours and minutes, then minutes and seconds in the final hour", () => {
    expect(formatLiveCountdown((3 * 3600 + 28 * 60 + 40) * 1000)).toBe("3h 28m");
    expect(formatLiveCountdown((59 * 60 + 59) * 1000)).toBe("59m 59s");
    expect(formatLiveCountdown(42 * 1000)).toBe("42s");
    expect(formatLiveCountdown(0)).toBeNull();
    expect(formatLiveCountdown(-5000)).toBeNull();
  });

  it("says when the first lot closes, then which lot is closing", () => {
    expect(liveSaleStatus(sale(), NOW)).toBe("First lot closes in 3h 28m");
    expect(liveSaleStatus(sale({ closesFrom: "18:00 GMT" }), NOW)).toBe(
      "First lot closes in 3h 28m · 18:00 GMT",
    );
    expect(liveSaleStatus(sale({ firstLotClosesAt: at(42, 18) }), NOW)).toBe(
      "First lot closes in 42m 18s",
    );
    expect(
      liveSaleStatus(sale({ firstLotClosesAt: at(42, 18), closesFrom: "18:00 GMT" }), NOW),
    ).toBe("First lot closes in 42m 18s");
    expect(liveSaleStatus(sale({ lot: { number: 17, of: 180 } }), NOW)).toBe(
      "Lot 17 of 180 · closing now",
    );
  });

  it("writes the closing figures as the spec does", () => {
    expect(
      liveSaleFigures(
        sale({ lot: { number: 17, of: 180 }, sold: 16, hammer: "£213k", bids: 1412, bidders: 324 }),
      ),
    ).toBe("16 sold · Hammer so far £213k · 1,412 bids · 324 bidders");
    expect(liveSaleFigures(sale({ bids: 1240, bidders: 318 }))).toBe("1,240 bids · 318 bidders");
  });

  it("puts the busiest sale first", () => {
    const ordered = busiestFirst([
      sale({ id: "a", bids: 10 }),
      sale({ id: "b", bids: 900 }),
      sale({ id: "c", bids: 10, bidders: 99 }),
    ]);
    expect(ordered.map((s) => s.id)).toEqual(["b", "c", "a"]);
  });
});

describe("LiveSaleBanner", () => {
  it("draws nothing when no sale is live", () => {
    const { container } = render(<LiveSaleBanner sales={[]} now={NOW} Link={PlainLink} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows three sales, busiest first, with the spec's rows", () => {
    render(
      <LiveSaleBanner
        Link={PlainLink}
        now={NOW}
        canOpenConsole
        sales={[
          sale({ id: "d", title: "Books", bids: 5 }),
          sale({
            id: "a",
            title: "Wine",
            bids: 1412,
            bidders: 324,
            lot: { number: 17, of: 180 },
            sold: 16,
            hammer: "£213k",
            consoleHref: "/console",
            href: "/sale",
          }),
          sale({ id: "b", title: "Watches", bids: 300, closesFrom: "18:00 GMT" }),
          sale({ id: "c", title: "Art", bids: 20 }),
        ]}
      />,
    );
    const region = screen.getByRole("region", { name: "Live now" });
    expect(within(region).getAllByRole("listitem")).toHaveLength(3);
    expect(
      within(region)
        .getAllByRole("heading")
        .map((h) => h.textContent),
    ).toEqual(["Wine", "Watches", "Art"]);
    expect(within(region).queryByText("Books")).toBeNull();
    const [wine, watches] = within(region).getAllByRole("listitem");
    expect(wine?.textContent).toContain("Lot 17 of 180 · closing now");
    expect(wine?.textContent).toContain("16 sold · Hammer so far £213k · 1,412 bids · 324 bidders");
    expect(watches?.textContent).toContain("First lot closes in 3h 28m · 18:00 GMT");
    expect(watches?.textContent).toContain("300 bids · 96 bidders");
    expect(within(region).queryByText(/to close/)).toBeNull();
  });

  it("gives every row the same actions: both for a viewer who may open the console", () => {
    const rows = ["a", "b", "c"].map((id, i) =>
      sale({ id, title: `Sale ${id}`, bids: 9 - i, href: `/s/${id}`, consoleHref: `/c/${id}` }),
    );
    render(<LiveSaleBanner sales={rows} now={NOW} Link={PlainLink} canOpenConsole />);
    for (const row of screen.getAllByRole("listitem")) {
      expect(
        within(row)
          .getAllByRole("link")
          .map((l) => l.textContent),
      ).toEqual(["Open console", "View sale"]);
    }
    expect(screen.getByRole("link", { name: "Open console for Sale a" })).toHaveAttribute(
      "href",
      "/c/a",
    );
  });

  it("gives every row View sale only for a viewer who may not, even when a console link exists", () => {
    const rows = ["a", "b"].map((id, i) =>
      sale({ id, title: `Sale ${id}`, bids: 9 - i, href: `/s/${id}`, consoleHref: `/c/${id}` }),
    );
    render(<LiveSaleBanner sales={rows} now={NOW} Link={PlainLink} />);
    for (const row of screen.getAllByRole("listitem")) {
      expect(
        within(row)
          .getAllByRole("link")
          .map((l) => l.textContent),
      ).toEqual(["View sale"]);
    }
  });

  it("shares three columns between the rows, so the figures line up", () => {
    const { container } = render(
      <LiveSaleBanner
        sales={[sale({ id: "a", href: "/a" }), sale({ id: "b", bids: 1, href: "/b" })]}
        now={NOW}
        Link={PlainLink}
      />,
    );
    expect(container.querySelector("ul")?.className).toContain("md:grid-cols-[");
    for (const row of container.querySelectorAll("li")) {
      expect(row.className).toContain("md:grid-cols-subgrid");
    }
  });

  it("links a fourth sale as '1 more live sale', as a link with an arrow, and pluralises more", () => {
    const four = ["a", "b", "c", "d"].map((id, i) => sale({ id, title: id, bids: 100 - i }));
    const { rerender } = render(
      <LiveSaleBanner sales={four} now={NOW} Link={PlainLink} saleroomHref="/saleroom" />,
    );
    const link = screen.getByRole("link", { name: "1 more live sale" });
    expect(link).toHaveAttribute("href", "/saleroom");
    expect(link.className).toContain("hover:underline");
    expect(link.className).toContain("focus-visible:underline");
    expect(link.querySelector("svg")).not.toBeNull();
    rerender(
      <LiveSaleBanner
        sales={[...four, sale({ id: "e", title: "e", bids: 1 })]}
        now={NOW}
        Link={PlainLink}
        saleroomHref="/saleroom"
      />,
    );
    expect(screen.getByRole("link", { name: "2 more live sales" })).toBeInTheDocument();
  });

  it("counts 'N more' from the total the page knows, when it was handed only some of the sales", () => {
    const some = ["a", "b", "c"].map((id, i) => sale({ id, title: id, bids: 100 - i }));
    render(
      <LiveSaleBanner
        sales={some}
        totalLive={7}
        now={NOW}
        Link={PlainLink}
        saleroomHref="/saleroom"
      />,
    );
    expect(screen.getByRole("link", { name: "4 more live sales" })).toHaveAttribute(
      "href",
      "/saleroom",
    );
  });

  it("names the saleroom in its error only when given one, and the sales list otherwise", () => {
    const { rerender } = render(
      <LiveSaleBanner
        sales={[]}
        now={NOW}
        Link={PlainLink}
        state="error"
        saleroomHref="/saleroom"
        salesHref="/sales"
      />,
    );
    expect(screen.getByRole("link", { name: "saleroom" })).toHaveAttribute("href", "/saleroom");
    rerender(
      <LiveSaleBanner sales={[]} now={NOW} Link={PlainLink} state="error" salesHref="/sales" />,
    );
    expect(screen.queryByRole("link", { name: "saleroom" })).toBeNull();
    expect(screen.getByRole("link", { name: "sales list" })).toHaveAttribute("href", "/sales");
    rerender(
      <LiveSaleBanner
        sales={[]}
        now={NOW}
        Link={PlainLink}
        state="error"
        variant="quiet"
        salesHref="/sales"
      />,
    );
    expect(screen.getByRole("link", { name: "sales list" })).toHaveAttribute("href", "/sales");
  });

  it("falls back to the sale list for the 'more' link, and hides it when there is neither link", () => {
    const four = ["a", "b", "c", "d"].map((id, i) => sale({ id, title: id, bids: 100 - i }));
    const { rerender } = render(
      <LiveSaleBanner sales={four} now={NOW} Link={PlainLink} salesHref="/sales" />,
    );
    expect(screen.getByRole("link", { name: "1 more live sale" })).toHaveAttribute(
      "href",
      "/sales",
    );
    rerender(<LiveSaleBanner sales={four} now={NOW} Link={PlainLink} />);
    expect(screen.queryByText(/more live sale/)).toBeNull();
  });

  it("takes the sale title's heading level from the caller", () => {
    render(<LiveSaleBanner sales={[sale()]} now={NOW} Link={PlainLink} headingLevel={3} />);
    expect(screen.getByRole("heading", { level: 3, name: "Fine Wine" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });

  it("is a heading level 2 by default, so no h3 appears without an h2 above it", () => {
    render(<LiveSaleBanner sales={[sale()]} now={NOW} Link={PlainLink} />);
    expect(screen.getByRole("heading", { level: 2, name: "Fine Wine" })).toBeInTheDocument();
  });

  it("leaves out the hammer and the links when they are not given", () => {
    render(<LiveSaleBanner sales={[sale({ bids: 1, bidders: 1 })]} now={NOW} Link={PlainLink} />);
    expect(screen.getByText("1 bid · 1 bidder")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("is one quiet line for people without saleroom access", () => {
    render(
      <LiveSaleBanner
        variant="quiet"
        Link={PlainLink}
        now={NOW}
        sales={[sale({ title: "Fine Wine", closesFrom: "18:00 GMT", href: "/sales/1" })]}
      />,
    );
    const line = screen.getByRole("region", { name: "Live now" });
    // The badge is the first item, with no separator after it; the parts after it have one each.
    expect(line.textContent?.replaceAll("\u00a0", " ")).toBe(
      "LiveFine Wine is live · closing from 18:00 GMT · View sale",
    );
    expect(line.firstElementChild?.textContent).toBe("Live");
    expect(line.className).toContain("min-h-11");
    expect(within(line).getByRole("link", { name: "View sale" })).toHaveAttribute(
      "href",
      "/sales/1",
    );
    expect(within(line).queryByRole("heading")).toBeNull();
  });

  it("pulses its dots every two seconds through the pulse token, which the kit stills under reduced motion", () => {
    const { container } = render(<LiveSaleBanner sales={[sale()]} now={NOW} Link={PlainLink} />);
    const dot = container.querySelector(".lax-live-dot-pulse");
    expect(dot).not.toBeNull();
    expect(dot?.closest("[data-tone]")?.className).toContain(
      "[--lax-motion-pulse:var(--staff-motion-live-pulse)]",
    );
  });

  it("draws a one-row skeleton, and an error that keeps the row's height", () => {
    const { container, rerender } = render(
      <LiveSaleBanner sales={[]} now={NOW} Link={PlainLink} state="loading" />,
    );
    expect(screen.getByRole("region", { name: "Live now" })).toHaveAttribute("aria-busy", "true");
    expect(container.querySelectorAll("li.min-h-20")).toHaveLength(1);
    rerender(
      <LiveSaleBanner
        sales={[]}
        now={NOW}
        Link={PlainLink}
        state="error"
        saleroomHref="/saleroom"
        retry={<button type="button">Try again</button>}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("min-h-20");
    expect(alert).toHaveTextContent("Live now could not load");
    expect(alert).toHaveTextContent(
      "The rest of Home is up to date. Try again, or open the saleroom.",
    );
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("draws the quiet line's skeleton and error as one line, not a full row", () => {
    const { container, rerender } = render(
      <LiveSaleBanner sales={[]} now={NOW} Link={PlainLink} state="loading" variant="quiet" />,
    );
    expect(container.querySelector("li")).toBeNull();
    expect(container.querySelector(".min-h-11")).not.toBeNull();
    expect(container.querySelector(".min-h-20")).toBeNull();
    rerender(
      <LiveSaleBanner
        sales={[]}
        now={NOW}
        Link={PlainLink}
        state="error"
        variant="quiet"
        retry={<button type="button">Try again</button>}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("min-h-11");
    expect(alert.className).not.toContain("min-h-20");
    expect(alert).toHaveTextContent("Live now could not load");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("shows the caller's own status line in place of the worded one", () => {
    render(
      <LiveSaleBanner
        Link={PlainLink}
        now={NOW}
        sales={[sale({ status: <span>Counting 41s</span> })]}
      />,
    );
    expect(screen.getByText("Counting 41s")).toBeInTheDocument();
    expect(screen.queryByText(/First lot closes in/)).toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <LiveSaleBanner
        Link={PlainLink}
        now={NOW}
        canOpenConsole
        sales={[sale({ hammer: "£213k", href: "/s", consoleHref: "/c" })]}
      />,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
