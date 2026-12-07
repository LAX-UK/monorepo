import { ResultsSaleRow } from "@/components/sections/results/results-sale-row";
import type { ResultsRowVM, ResultsStripVM } from "@/lib/marketing/results-page.vm";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/media/bid-responsive-img", () => ({
  BidResponsiveImg: ({ src }: { src: string }) => <img src={src} alt="" />,
}));

vi.mock("@/components/ui/media-image", () => ({
  MediaImage: ({ alt, priority }: { alt: string; priority?: boolean }) => (
    <span data-testid="cover" data-priority={priority ? "true" : "false"}>
      {alt}
    </span>
  ),
}));

const base: ResultsRowVM = {
  id: "s1",
  href: "/sales/sale/september-modern-british-s1",
  title: "September Modern British",
  covers: [{ url: "/a.jpg", alt: "Harbour lights" }],
  endedLabel: "Ended Thu 15 Oct · online",
  figures: { state: "final", sold: "18 of 24", total: "£186,400" },
  actionLabel: "See results",
  endedAtIso: "2026-10-15T20:00:00.000Z",
};

describe("ResultsSaleRow", () => {
  it("shows the figures and links the title and the action to the sale", () => {
    render(
      <ul>
        <ResultsSaleRow row={base} />
      </ul>,
    );
    const row = screen.getByRole("listitem");
    expect(within(row).getByText("18 of 24")).toBeInTheDocument();
    expect(within(row).getByText("£186,400")).toBeInTheDocument();
    expect(within(row).getByText("Ended Thu 15 Oct · online")).toBeInTheDocument();
    expect(within(row).queryByText("Finalising")).toBeNull();
    for (const link of within(row).getAllByRole("link")) {
      expect(link).toHaveAttribute("href", base.href);
    }
  });

  it("loads only the first cover of the page's first row eagerly: that is what is painted largest", () => {
    const { rerender } = render(
      <ul>
        <ResultsSaleRow
          row={{
            ...base,
            covers: [
              { url: "/a.jpg", alt: "A" },
              { url: "/b.jpg", alt: "B" },
            ],
          }}
          priority
        />
      </ul>,
    );
    expect(screen.getAllByTestId("cover").map((c) => c.dataset.priority)).toEqual([
      "true",
      "false",
    ]);
    rerender(
      <ul>
        <ResultsSaleRow row={base} />
      </ul>,
    );
    expect(screen.getAllByTestId("cover").every((c) => c.dataset.priority === "false")).toBe(true);
  });

  it("marks a finalising sale and says the figures are to follow", () => {
    render(
      <ul>
        <ResultsSaleRow
          row={{ ...base, figures: { state: "finalising" }, actionLabel: "View the sale" }}
        />
      </ul>,
    );
    expect(screen.getByText("Finalising")).toBeInTheDocument();
    expect(screen.getAllByText("To follow")).toHaveLength(2);
    expect(screen.getByRole("link", { name: /View the sale/ })).toBeInTheDocument();
  });

  it("leaves out the total when nothing sold", () => {
    render(
      <ul>
        <ResultsSaleRow
          row={{ ...base, figures: { state: "final", sold: "0 of 24", total: null } }}
        />
      </ul>,
    );
    expect(screen.getByText("0 of 24")).toBeInTheDocument();
    expect(screen.queryByText("Total with premium")).toBeNull();
  });
});

describe("ResultsSaleRow price strip (opt-in)", () => {
  const tiles = [
    {
      lotId: "l4",
      href: "/lot/estuary-evening/l4",
      title: "Estuary, Evening",
      label: "Top lot",
      imageUrl: "/4.jpg",
      price: "£8,750",
      name: "Lot 4, Estuary, Evening, sold for £8,750",
    },
    {
      lotId: "l2",
      href: "/lot/two/l2",
      title: "Two",
      label: "Lot 2",
      imageUrl: "/2.jpg",
      price: null,
      name: "Lot 2, Two, sold at LAX Auctions",
    },
  ];
  const withStrip = (strip: ResultsStripVM): ResultsRowVM => ({ ...base, strip });

  it("is absent by default: no strip, covers and the primary action stay", () => {
    const { container } = render(
      <ul>
        <ResultsSaleRow row={base} />
      </ul>,
    );
    expect(container.querySelector("[data-results-strip]")).toBeNull();
    expect(screen.getAllByTestId("cover")).toHaveLength(2);
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("with a strip: one row link, each tile its own named link with the label inside", () => {
    const { container } = render(
      <ul>
        <ResultsSaleRow row={withStrip({ tiles, note: "Sold at LAX Auctions" })} />
      </ul>,
    );
    expect(screen.queryByTestId("cover")).toBeNull();
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      base.href,
      "/lot/estuary-evening/l4",
      "/lot/two/l2",
    ]);
    const top = screen.getByRole("link", { name: "Lot 4, Estuary, Evening, sold for £8,750" });
    expect(top).toHaveAttribute("title", "Estuary, Evening");
    // The label and the price sit inside the tile's link.
    expect(within(top).getByText("Top lot")).toBeInTheDocument();
    expect(within(top).getByText("£8,750")).toBeInTheDocument();
    expect(container.querySelectorAll("[data-results-strip] > li")).toHaveLength(2);
    // One note under the strip, not a caption on every tile.
    expect(screen.getAllByText("Sold at LAX Auctions")).toHaveLength(1);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps a seven-figure price whole, on one line, with the full price in the name", () => {
    const big = {
      ...tiles[0],
      price: "£1,250,000",
      name: "Lot 4, Estuary, Evening, sold for £1,250,000",
    } as (typeof tiles)[number];
    render(
      <ul>
        <ResultsSaleRow row={withStrip({ tiles: [big], note: null })} />
      </ul>,
    );
    const price = screen.getByText("£1,250,000");
    expect(price.className).toContain("whitespace-nowrap");
    expect(price.className).toContain("tabular-nums");
    expect(price.className).toContain("truncate");
    expect(screen.getByRole("link", { name: /sold for £1,250,000$/ })).toBeInTheDocument();
  });

  it("goes horizontal at xl, so tablets and small laptops stack", () => {
    const { container } = render(
      <ul>
        <ResultsSaleRow row={withStrip({ tiles, note: null })} />
      </ul>,
    );
    const html = container.innerHTML;
    expect(html).toContain("xl:flex-row");
    expect(html).not.toContain("lg:flex-row");
    expect(html).not.toContain("md:flex-row");
  });

  it("with an empty strip the row is text only", () => {
    const { container } = render(
      <ul>
        <ResultsSaleRow row={withStrip({ tiles: [], note: null })} />
      </ul>,
    );
    expect(container.querySelector("[data-results-strip]")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByText("18 of 24")).toBeInTheDocument();
  });
});
