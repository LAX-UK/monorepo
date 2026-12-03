import { hangLot } from "@/lib/hang/hang-fixtures";
import { homeLotCard } from "@/lib/home-sections/lot-card";
import type { HomeLotRail } from "@/lib/home-sections/types";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HomeLotGrid } from "./home-lot-grid";
import { HomeNotableResultsSection } from "./home-notable-results";

vi.mock("@/components/ui/media-image", () => ({
  MediaImage: ({ sizes }: { sizes: string }) => <img alt="" data-sizes={sizes} />,
}));
vi.mock("@/components/marketing/watchlist-heart-button", () => ({
  MarketingWatchlistHeart: () => null,
}));
vi.mock("@/components/lot-card/lot-card-quick-look", () => ({ LotCardQuickLook: () => null }));
vi.mock("@/components/lot-card/lot-card-bidder-state", () => ({ LotCardBidderState: () => null }));

const lot = (n: number) =>
  homeLotCard(
    hangLot({
      id: `n${n}`,
      title: `Lot title ${n}`,
      status: "ended",
      hasWinner: true,
      currentPrice: `${n}000.00`,
      images: [`/n${n}.jpg`],
    }),
    null,
    {},
    new Date("2026-11-24T12:00:00.000Z"),
    {},
  );
const watch = { isAuthenticated: false, watchedLotIds: [], canParticipate: true };
const rail: HomeLotRail = {
  heading: "Notable results",
  subtitle: "The highest prices at LAX Bid in the last 12 months",
  seeAll: { href: "/results", label: "All results" },
  lots: [1, 2, 3, 4].map(lot),
};

describe("HomeNotableResultsSection", () => {
  it("names the section, links to all results, and draws one card per lot", () => {
    render(<HomeNotableResultsSection rail={rail} watch={watch} />);
    expect(screen.getByRole("heading", { level: 2, name: "Notable results" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /All results/ }).getAttribute("href")).toBe("/results");
    expect(screen.getAllByRole("link", { name: /Lot title/ })).toHaveLength(4);
  });

  it("sizes its pictures for four across from a tablet up, the rails' for three", () => {
    const { container, unmount } = render(<HomeNotableResultsSection rail={rail} watch={watch} />);
    const notable = new Set([...container.querySelectorAll("img")].map((i) => i.dataset.sizes));
    unmount();
    const grid = render(<HomeLotGrid lots={rail.lots} label="Lots" watch={watch} />);
    const rails = new Set([...grid.container.querySelectorAll("img")].map((i) => i.dataset.sizes));
    expect([...notable]).toEqual(["(max-width: 768px) 50vw, 25vw"]);
    expect([...rails]).toEqual(["(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 25vw"]);
  });
});
