import { HomeResultsBandSection } from "@/components/sections/home/sections/home-results-band";
import type { HomeResultsBand } from "@/lib/home-sections/types";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/media/bid-responsive-img", () => ({
  BidResponsiveImg: ({ src }: { src: string }) => <img src={src} alt="" />,
}));
vi.mock("@/components/ui/media-image", () => ({ MediaImage: () => null }));

const band: HomeResultsBand = {
  subtitle: "Prices include buyer’s premium",
  seeAll: { href: "/results", label: "All results" },
  rows: [
    {
      id: "s1",
      href: "/sales/sale/autumn-s1",
      title: "Autumn Modern British",
      covers: [],
      endedLabel: "Ended Mon 9 Nov · online",
      figures: { state: "final", sold: "6 of 8", total: "£1,420,000" },
      actionLabel: "See results",
      endedAtIso: "2026-11-09T20:00:00.000Z",
      strip: {
        note: null,
        tiles: [
          {
            lotId: "l1",
            href: "/lot/work/l1",
            title: "Work",
            label: "Top lot",
            imageUrl: "/1.jpg",
            price: "£1,250,000",
            name: "Lot 1, Work, sold for £1,250,000",
          },
        ],
      },
    },
  ],
};

describe("HomeResultsBandSection", () => {
  it("renders the heading, subtitle, link, and each row with its strip", () => {
    render(<HomeResultsBandSection band={band} />);
    expect(screen.getByRole("heading", { name: "Recent results" })).toBeInTheDocument();
    expect(screen.getByText("Prices include buyer’s premium")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /All results/ })).toHaveAttribute("href", "/results");
    expect(screen.getByRole("link", { name: "Autumn Modern British" })).toHaveAttribute(
      "href",
      "/sales/sale/autumn-s1",
    );
    const tile = screen.getByRole("link", { name: "Lot 1, Work, sold for £1,250,000" });
    expect(within(tile).getByText("Top lot")).toBeInTheDocument();
    expect(within(tile).getByText("£1,250,000")).toBeInTheDocument();
  });
});
