import type { HomeLotCard } from "@/lib/home-sections/types";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/marketing/watchlist-heart-button", () => ({
  MarketingWatchlistHeart: () => <button type="button" data-testid="watch-heart" />,
}));
vi.mock("@/components/lot-card/lot-card-quick-look", () => ({ LotCardQuickLook: () => null }));
vi.mock("@/components/lot-card/lot-card-bidder-state", () => ({ LotCardBidderState: () => null }));
vi.mock("@/components/ui/media-image", () => ({ MediaImage: () => null }));

import { HomeLot } from "./home-lot";

const card = (over: Partial<HomeLotCard> = {}): HomeLotCard =>
  ({
    id: "l1",
    href: "/lot/x/l1",
    title: "Screenprint",
    artistName: "A. Painter",
    imageUrl: null,
    displayStyle: "wall",
    watchable: true,
    status: "scheduled",
    lotLabel: "Lot 7",
    estimate: null,
    line: { label: "Starting bid", value: "£3,000", time: "none", startsAt: null, endsAt: null },
    ...over,
  }) as HomeLotCard;

const watch = { isAuthenticated: false, watchedLotIds: [], canParticipate: true };

describe("HomeLot watch heart", () => {
  it("shows the heart on a lot LAX runs", () => {
    render(<HomeLot lot={card()} watch={watch} />);
    expect(screen.getByTestId("watch-heart")).toBeInTheDocument();
  });

  it("hides the heart on a lot run on LAX Auctions, whatever the card says", () => {
    const line = { ...card().line, external: true as const };
    render(<HomeLot lot={card({ watchable: true, line })} watch={watch} />);
    expect(screen.queryByTestId("watch-heart")).not.toBeInTheDocument();
  });
});

describe("HomeLot sale line", () => {
  it("names the sale under the price when the section mixes sales", () => {
    render(<HomeLot lot={card({ saleTitle: "Winter Evening Sale" })} watch={watch} showSale />);
    expect(screen.getByText("Winter Evening Sale")).toBeInTheDocument();
  });

  it("leaves the sale out when the section draws from one sale", () => {
    render(<HomeLot lot={card({ saleTitle: "Winter Evening Sale" })} watch={watch} />);
    expect(screen.queryByText("Winter Evening Sale")).toBeNull();
  });

  it("draws no line when the lot carries none", () => {
    render(<HomeLot lot={card()} watch={watch} showSale />);
    expect(screen.queryByText("Winter Evening Sale")).toBeNull();
  });
});

describe("HomeLot room line", () => {
  it("says a room sale's lot is in the room, and now while the sale is on", () => {
    render(<HomeLot lot={card({ inRoomOnly: true, status: "active" })} watch={watch} />);
    expect(screen.getByText("In the room now")).toBeInTheDocument();
  });

  it("says just 'In the room' before the sale opens", () => {
    render(<HomeLot lot={card({ inRoomOnly: true, status: "scheduled" })} watch={watch} />);
    expect(screen.getByText("In the room")).toBeInTheDocument();
  });

  it("says nothing of the room for an online lot", () => {
    render(<HomeLot lot={card()} watch={watch} />);
    expect(screen.queryByText(/In the room/)).toBeNull();
  });
});
