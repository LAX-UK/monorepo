import { hangLot } from "@/lib/hang/hang-fixtures";
import { homeLotCard } from "@/lib/home-sections/lot-card";
import type { HomeLotRail } from "@/lib/home-sections/types";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/media-image", () => ({
  MediaImage: ({ sizes }: { sizes: string }) => <img alt="" data-sizes={sizes} />,
}));
vi.mock("@/components/marketing/watchlist-heart-button", () => ({
  MarketingWatchlistHeart: () => null,
}));
vi.mock("@/components/lot-card/lot-card-quick-look", () => ({ LotCardQuickLook: () => null }));
vi.mock("@/components/lot-card/lot-card-bidder-state", () => ({ LotCardBidderState: () => null }));

import { HomeLotsSection } from "./home-lots-section";

afterEach(cleanup);

const now = new Date("2026-11-24T12:00:00.000Z");
const watch = { isAuthenticated: false, watchedLotIds: [], canParticipate: true };
const card = (n: number) => ({
  ...homeLotCard(
    hangLot({ id: `l${n}`, title: `Lot title ${n}`, images: [`/l${n}.jpg`] }),
    null,
    {},
    now,
  ),
  saleTitle: n % 2 ? "Winter Evening Sale" : "Photographs & Fine Prints",
});
const rail = (count: number): HomeLotRail => ({
  heading: "Bid now",
  subtitle: "From every sale open for bidding, closing soonest first",
  seeAll: { href: "/sales?tab=live", label: "All live lots (13)" },
  lots: Array.from({ length: count }, (_, i) => card(i + 1)),
});

describe("HomeLotsSection", () => {
  it("names the section and draws one card per lot, each with its sale", () => {
    render(<HomeLotsSection id="home-bid-now" rail={rail(8)} watch={watch} />);
    expect(screen.getByRole("heading", { level: 2, name: "Bid now" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /Lot title/ })).toHaveLength(8);
    expect(screen.getAllByText("Winter Evening Sale")).toHaveLength(4);
    expect(screen.getAllByText("Photographs & Fine Prints")).toHaveLength(4);
  });

  it("links to all live lots beside the heading and again as a button under the cards", () => {
    const { container } = render(
      <HomeLotsSection id="home-bid-now" rail={rail(8)} watch={watch} />,
    );
    const links = screen.getAllByRole("link", { name: /All live lots \(13\)/ });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/sales?tab=live",
      "/sales?tab=live",
    ]);
    // Beside the heading from a desktop; under the cards below it.
    expect(links[0]?.className).toContain("max-lg:hidden");
    expect(links[1]?.closest("div")?.className).toContain("lg:hidden");
    expect(container.querySelectorAll("section")).toHaveLength(1);
  });

  it("shows four cards on a phone and a tablet, all of them from a desktop", () => {
    const { container } = render(
      <HomeLotsSection id="home-bid-now" rail={rail(8)} watch={watch} />,
    );
    const grid = container.querySelector("ul");
    expect(grid?.className).toContain("max-lg:[&>li:nth-child(n+5)]:hidden");
    expect(grid?.className).toContain("lg:grid-cols-4");
    expect(grid?.className).toContain("md:grid-cols-2");
    expect(grid?.querySelectorAll("li")).toHaveLength(8);
  });

  it("sizes its pictures for two columns, then four", () => {
    const { container } = render(
      <HomeLotsSection id="home-bid-now" rail={rail(4)} watch={watch} />,
    );
    const sizes = new Set([...container.querySelectorAll("img")].map((img) => img.dataset.sizes));
    expect([...sizes]).toEqual(["(max-width: 1023px) 50vw, 25vw"]);
  });

  it("draws no link or button when the section has none", () => {
    const { seeAll: _seeAll, ...withoutLink } = rail(4);
    render(<HomeLotsSection id="home-highlights" rail={withoutLink} watch={watch} />);
    expect(screen.queryByRole("link", { name: /All live lots/ })).toBeNull();
    expect(screen.getAllByRole("link", { name: /Lot title/ })).toHaveLength(4);
  });
});
