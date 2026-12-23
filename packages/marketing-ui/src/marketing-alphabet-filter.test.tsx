import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingAlphabetFilter, marketingAlphabetHref } from "./marketing-alphabet-filter.js";
import { MarketingVideoPoster } from "./marketing-video-poster.js";

describe("MarketingAlphabetFilter", () => {
  it("renders All plus A–Z links and marks the active letter", () => {
    render(<MarketingAlphabetFilter basePath="/artists" active="f" />);
    const nav = screen.getByRole("navigation", { name: "Filter by first letter" });
    const links = within(nav).getAllByRole("link");
    expect(links).toHaveLength(27);
    expect(within(nav).getByRole("link", { name: "F" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "F" })).toHaveAttribute(
      "href",
      "/artists?letter=f",
    );
    expect(within(nav).getByRole("link", { name: "All" })).not.toHaveAttribute("aria-current");
  });

  it("marks All active when no letter is selected", () => {
    render(<MarketingAlphabetFilter basePath="/artists" active={null} />);
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page");
    expect(marketingAlphabetHref("/artists", null)).toBe("/artists");
  });

  it("uses a custom href builder, leaves empty letters unlinked and adds the other buckets", () => {
    render(
      <MarketingAlphabetFilter
        basePath="/artists"
        active="b"
        hrefFor={(letter) =>
          letter ? `/artists/letter/${letter === "#" ? "0" : letter}` : "/artists"
        }
        counts={[
          { letter: "a", count: 3 },
          { letter: "b", count: 1 },
          { letter: "#", count: 2 },
        ]}
        includeOtherBuckets
      />,
    );
    expect(screen.getByRole("link", { name: "A" })).toHaveAttribute("href", "/artists/letter/a");
    expect(screen.queryByRole("link", { name: "C" })).toBeNull();
    expect(screen.getByLabelText("C, no names")).toHaveAttribute("aria-disabled", "true");
    // Letters with no names are quiet and dashed like an unavailable kit chip, not faded.
    const empty = screen.getByLabelText("C, no names");
    expect(empty).toHaveClass("border-dashed", "text-lax-subtle", "cursor-not-allowed");
    expect(empty.tagName).toBe("SPAN");
    expect(empty.className).not.toMatch(/opacity/);
    expect(screen.getByRole("link", { name: "Names starting with a number" })).toHaveAttribute(
      "href",
      "/artists/letter/0",
    );
    expect(screen.getByLabelText("Other names, no names")).toBeInTheDocument();
  });
});

describe("MarketingAlphabetFilter on the kit", () => {
  it("draws the selected letter with the ink edge, selected overlay and semibold, and a link", () => {
    render(<MarketingAlphabetFilter basePath="/artists" active="f" />);
    const selected = screen.getByRole("link", { name: "F" });
    expect(selected).toHaveClass("border-lax-ink", "lax-overlay-selected", "font-semibold");
    const other = screen.getByRole("link", { name: "G" });
    expect(other).not.toHaveClass("border-lax-ink");
    expect(other.className).toContain("hover:lax-overlay-hover");
    expect(other.className).toContain("lax-focus");
  });

  it("draws letters as compact cells and All as a pill, with 44px touch targets", () => {
    render(<MarketingAlphabetFilter basePath="/artists" active={null} includeOtherBuckets />);
    const letter = screen.getByRole("link", { name: "A" });
    expect(letter).toHaveClass("h-lax-control-md", "min-w-lax-control-md", "rounded-lax-control");
    expect(letter).toHaveClass("lax-target");
    const all = screen.getByRole("link", { name: "All" });
    expect(all).toHaveClass("rounded-lax-pill", "border-lax-ink", "font-semibold");
    expect(all).toHaveAttribute("aria-current", "page");
    expect(all).toHaveClass("lax-target");
  });

  it("keeps the strip on one line and carries no legacy colour classes", () => {
    const { container } = render(
      <MarketingAlphabetFilter basePath="/artists" active="a" counts={[]} includeOtherBuckets />,
    );
    const list = container.querySelector("ul");
    expect(list).toHaveClass("flex", "w-max");
    expect(list?.className).not.toContain("flex-wrap");
    expect(container.innerHTML).not.toMatch(
      /text-on-surface|surface-container|bg-primary|text-lax-disabled-fg/,
    );
  });

  it("is a labelled navigation landmark that scrolls as a ScrollRow", () => {
    render(<MarketingAlphabetFilter basePath="/artists" active="a" ariaLabel="Jump to letter" />);
    const nav = screen.getByRole("navigation", { name: "Jump to letter" });
    expect(nav).toHaveAttribute("data-scroll-row");
  });

  it("links # and Other to their buckets and keeps the active one selected", () => {
    const hrefFor = (letter: string | null) =>
      letter
        ? `/artists/letter/${letter === "#" ? "0" : letter}?sort=popular`
        : "/artists?sort=popular";
    render(
      <MarketingAlphabetFilter
        basePath="/artists"
        active="other"
        hrefFor={hrefFor}
        counts={[
          { letter: "other", count: 4 },
          { letter: "#", count: 1 },
        ]}
        includeOtherBuckets
      />,
    );
    expect(screen.getByRole("link", { name: "Other names" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Names starting with a number" })).toHaveAttribute(
      "href",
      "/artists/letter/0?sort=popular",
    );
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute(
      "href",
      "/artists?sort=popular",
    );
  });

  it("keeps the active letter linked even when the counts say it is empty", () => {
    render(<MarketingAlphabetFilter basePath="/artists" active="q" counts={[]} />);
    expect(screen.getByRole("link", { name: "Q" })).toHaveAttribute("aria-current", "page");
  });
});

describe("MarketingVideoPoster", () => {
  it("links out in a new tab with an accessible name", () => {
    render(<MarketingVideoPoster href="https://vimeo.com/1" title="Studio visit" />);
    const link = screen.getByRole("link", {
      name: "Watch film: Studio visit (opens in a new tab)",
    });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });
});
