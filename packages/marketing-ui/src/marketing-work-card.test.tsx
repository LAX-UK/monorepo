import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingWorkCard, MarketingWorkGrid } from "./marketing-work-card.js";

describe("MarketingWorkCard footer", () => {
  it("pins the note and the footer together at the bottom, the note first and quieter", () => {
    render(
      <MarketingWorkCard
        href="/artworks/reed-study"
        title="Reed Study"
        media={<img src="/x.webp" alt="" />}
        subtitle={<span>Elias Moore</span>}
        footerNote={<p>Limited edition of 24</p>}
        footer={<p>£95.00</p>}
      />,
    );
    const note = screen.getByText("Limited edition of 24").closest("[data-slot='footer-note']");
    const footer = screen.getByText("£95.00").closest("[data-slot='footer']");
    expect(note).not.toBeNull();
    expect(footer).not.toBeNull();
    // One bottom block holds both, so they line up across a row.
    expect(note?.parentElement).toBe(footer?.parentElement);
    expect(note?.parentElement?.className).toContain("mt-auto");
    expect(note?.className).toContain("text-on-surface-variant");
    expect(footer?.className).toContain("font-medium");
    if (!note || !footer) throw new Error("footer slots missing");
    expect(note.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The artist stays directly under the title, outside the pinned block.
    expect(screen.getByText("Elias Moore").closest("[data-slot='footer-note']")).toBeNull();
  });

  it("renders no bottom block when there is nothing to pin", () => {
    const { container } = render(
      <MarketingWorkCard href="/w" title="Work" media={<img src="/x.webp" alt="" />} />,
    );
    expect(container.querySelector("[data-slot='footer']")).toBeNull();
    expect(container.querySelector(".mt-auto")).toBeNull();
  });
});

describe("MarketingWorkGrid", () => {
  it("keeps every card full height through the reveal wrapper so footers share a row edge", () => {
    const { container } = render(
      <MarketingWorkGrid>
        <MarketingWorkCard key="a" href="/a" title="A" media={<img src="/a.webp" alt="" />} />
      </MarketingWorkGrid>,
    );
    const inner = container.querySelector(".reveal__inner");
    expect(inner?.className).toContain("h-full");
    expect(inner?.parentElement?.className).toContain("h-full");
  });
});

describe("MarketingWorkCard media style", () => {
  const frameOf = (container: HTMLElement) => container.querySelector("[data-media-style]");

  it("keeps the product's own mat when no style is given", () => {
    const { container } = render(
      <MarketingWorkCard href="/a" title="A" media={<img src="/x.webp" alt="" />} />,
    );
    const mat = container.querySelector(".marketing-work-mat");
    expect(mat?.className).toContain("aspect-[4/5]");
    expect(frameOf(container)).toBeNull();
  });

  it.each([
    ["wall", "aspect-[4/5]", "object-contain"],
    ["object", "aspect-[4/5]", "object-contain"],
    ["product", "aspect-[4/5]", "object-contain"],
    ["showcase", "aspect-[4/5]", "object-contain"],
    ["document", "aspect-[4/5]", "object-contain"],
  ] as const)("frames a %s lot as %s and fits its picture with %s", (style, aspect, fit) => {
    const { container } = render(
      <MarketingWorkCard
        href="/a"
        title="A"
        mediaStyle={style}
        media={<img src="/x.webp" alt="" />}
      />,
    );
    const frame = frameOf(container);
    expect(frame?.getAttribute("data-media-style")).toBe(style);
    expect(frame?.className).toContain(aspect);
    expect(container.querySelector("[data-media-style] span")?.className).toContain(fit);
  });

  it("gives every style one frame: the same mat and shadow", () => {
    for (const style of ["wall", "object", "product", "showcase", "document"] as const) {
      const card = render(
        <MarketingWorkCard
          href="/a"
          title="A"
          mediaStyle={style}
          media={<img src="/x.webp" alt="" />}
        />,
      );
      expect(frameOf(card.container)?.className).toContain("marketing-work-mat");
      expect(frameOf(card.container)?.className).toContain("marketing-lot-wall");
      card.unmount();
    }
  });
});

describe("MarketingWorkCard overlay action", () => {
  it("shows a control over the mat only when given one", () => {
    const { rerender } = render(
      <MarketingWorkCard href="/a" title="Reed Study" media={<img src="/x.webp" alt="" />} />,
    );
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    rerender(
      <MarketingWorkCard
        href="/a"
        title="Reed Study"
        media={<img src="/x.webp" alt="" />}
        overlayAction={<button type="button">Save</button>}
      />,
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });
});

describe("MarketingWorkCard card link", () => {
  function renderCard() {
    return render(
      <MarketingWorkCard
        href="/works/reed"
        title="Reed Study"
        media={<img src="/x.webp" alt="" />}
        overlayAction={<button type="button">Save on mat</button>}
        action={<button type="button">Save beside title</button>}
        subtitle={<a href="/artists/reed">Reed</a>}
        footer={<a href="/alerts">Get alerts</a>}
      />,
    );
  }

  it("has one link to the work, the title, with no hidden picture link", () => {
    const { container } = renderCard();
    expect(container.querySelectorAll("a[href='/works/reed']")).toHaveLength(1);
    expect(container.querySelector("a[aria-hidden], a[tabindex='-1']")).toBeNull();
    const link = screen.getByRole("link", { name: "Reed Study" });
    expect(link).toHaveClass("after:absolute", "after:inset-0");
    expect(link.hasAttribute("data-card-link")).toBe(true);
  });

  it("is the box the link layer fills, and draws the focus ring around the whole card", () => {
    renderCard();
    const card = screen.getByTestId("marketing-work-card");
    expect(card).toHaveClass("relative", "has-[[data-card-link]:focus-visible]:outline-ring");
  });

  it("raises every control with its own job above the layer, and they do not open the card", () => {
    renderCard();
    for (const name of ["Save on mat", "Save beside title"]) {
      expect(screen.getByRole("button", { name }).parentElement).toHaveClass("z-10");
    }
    expect(screen.getByRole("link", { name: "Reed" }).closest("div")).toHaveClass(
      "[&_a]:relative",
      "[&_a]:z-10",
    );
    expect(
      screen.getByRole("link", { name: "Get alerts" }).closest("[data-slot=footer]"),
    ).toHaveClass("[&_:is(a,button)]:relative", "[&_:is(a,button)]:z-10");
    // The raised links keep their own destinations.
    expect(screen.getByRole("link", { name: "Reed" }).getAttribute("href")).toBe("/artists/reed");
  });
});

describe("MarketingWorkCard picture", () => {
  it("is hidden from assistive technology, so the title is read once, not again as the alt", () => {
    render(
      <MarketingWorkCard
        href="/works/reed"
        title="Reed Study"
        media={<img src="/x.webp" alt="Reed Study" />}
      />,
    );
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getAllByText("Reed Study")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Reed Study" })).toBeInTheDocument();
  });

  it("leaves the status pill and badge exposed, as they were beside the picture link", () => {
    render(
      <MarketingWorkCard
        href="/works/reed"
        title="Reed Study"
        media={<img src="/x.webp" alt="Reed Study" />}
        mediaBadge={<span>Yours</span>}
        mediaStatus={<span>Sold</span>}
      />,
    );
    expect(screen.getByText("Yours").closest("[aria-hidden]")).toBeNull();
    expect(screen.getByText("Sold").closest("[aria-hidden]")).toBeNull();
  });
});
