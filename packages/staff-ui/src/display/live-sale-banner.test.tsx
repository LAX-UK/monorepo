import { PlainLink } from "@auction/ui/lax";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  type LiveSale,
  LiveSaleBanner,
  busiestFirst,
  formatLiveCountdown,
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
    expect(liveSaleStatus(sale({ firstLotClosesAt: at(42, 10) }), NOW)).toBe(
      "First lot closes in 42m 10s",
    );
    expect(liveSaleStatus(sale({ lot: { number: 17, of: 180, closingNow: true } }), NOW)).toBe(
      "Lot 17 of 180 · closing now",
    );
    expect(liveSaleStatus(sale({ lot: { number: 3, of: 90, closesAt: at(42, 10) } }), NOW)).toBe(
      "Lot 3 of 90 · 42m 10s to close",
    );
    expect(liveSaleStatus(sale({ lot: { number: 3, of: 90, closesAt: at(-1) } }), NOW)).toBe(
      "Lot 3 of 90 · closing now",
    );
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

  it("shows three sales, busiest first, with inline figures and the caller's actions", () => {
    render(
      <LiveSaleBanner
        Link={PlainLink}
        now={NOW}
        sales={[
          sale({ id: "d", title: "Books", bids: 5 }),
          sale({
            id: "a",
            title: "Wine",
            bids: 1240,
            bidders: 318,
            lot: { number: 17, of: 180, closingNow: true },
            hammer: "£213k",
            actions: [{ label: "Open console", href: "/console" }],
          }),
          sale({ id: "b", title: "Watches", bids: 300 }),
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
    expect(within(region).getByText("Lot 17 of 180 · closing now")).toBeInTheDocument();
    expect(
      within(region).getByText("1,240 bids · 318 bidders · £213k hammer so far"),
    ).toBeInTheDocument();
    expect(within(region).queryByText("Bidders")).toBeNull();
    expect(within(region).getByRole("link", { name: "Open console" })).toHaveAttribute(
      "href",
      "/console",
    );
  });

  it("links a fourth sale as '1 more live sale' and pluralises more", () => {
    const four = ["a", "b", "c", "d"].map((id, i) => sale({ id, title: id, bids: 100 - i }));
    const { rerender } = render(
      <LiveSaleBanner sales={four} now={NOW} Link={PlainLink} saleroomHref="/saleroom" />,
    );
    expect(screen.getByRole("link", { name: "1 more live sale" })).toHaveAttribute(
      "href",
      "/saleroom",
    );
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

  it("takes the sale title's heading level from the caller", () => {
    render(<LiveSaleBanner sales={[sale()]} now={NOW} Link={PlainLink} headingLevel={3} />);
    expect(screen.getByRole("heading", { level: 3, name: "Fine Wine" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });

  it("is a heading level 2 by default, so no h3 appears without an h2 above it", () => {
    render(<LiveSaleBanner sales={[sale()]} now={NOW} Link={PlainLink} />);
    expect(screen.getByRole("heading", { level: 2, name: "Fine Wine" })).toBeInTheDocument();
  });

  it("leaves out the hammer and the actions when they are not given", () => {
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
    expect(line.textContent).toBe("Live· Fine Wine is live· closing from 18:00 GMT· View sale");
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
    expect(dot?.closest("[data-tone]")?.className).toContain("[--lax-motion-pulse:2s]");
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

  it("has no axe violations", async () => {
    const { container } = render(
      <LiveSaleBanner
        Link={PlainLink}
        now={NOW}
        sales={[sale({ hammer: "£213k", actions: [{ label: "Open console", href: "/c" }] })]}
      />,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
