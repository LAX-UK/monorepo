import { LotBidHistory } from "@/components/lot-page/lot-bid-history";
import { buildLotPageView } from "@/lib/lot-page/build-lot-page-view";
import { NO_LOT_VIEWER } from "@/lib/lot-page/lot-viewer";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/time/use-clock", () => ({
  useClockNow: () => Date.parse("2026-11-26T10:05:00Z"),
}));

const VIEW = buildLotPageView({
  lifecycle: "live",
  now: new Date("2026-11-26T10:05:00Z"),
  msLeft: 3_600_000,
  startsAt: "2026-11-25T18:00:00Z",
  endsAt: "2026-11-26T11:00:00Z",
  amounts: { starting: "100.00", current: "300.00", hammer: null, soldForWithPremium: null },
  estimate: { low: "200", high: "400" },
  bidCount: 4,
  reserve: "met",
  nextBid: "320.00",
  extendedByMs: null,
  saleroom: null,
  signedIn: true,
  viewer: NO_LOT_VIEWER,
});

const at = (minutesAgo: number) =>
  new Date(Date.parse("2026-11-26T10:05:00Z") - minutesAgo * 60_000).toISOString();

const context = {
  live: true,
  view: VIEW,
  history: {
    total: 4,
    entries: [
      { amount: "300.00", channel: "online", placedAt: at(0), isViewer: true, paddleEnding: null },
      { amount: "280.00", channel: "online", placedAt: at(1), isViewer: false, paddleEnding: "47" },
      { amount: "260.00", channel: "phone", placedAt: at(2), isViewer: false, paddleEnding: "07" },
      { amount: "240.00", channel: "online", placedAt: at(3), isViewer: false, paddleEnding: null },
    ],
  },
  nowMs: Date.parse("2026-11-26T10:05:00Z"),
  currentPrice: "300.00",
  nextBid: "320.00",
  viewer: NO_LOT_VIEWER,
};

vi.mock("@/components/lot-page/lot-page-view-context", () => ({
  useLotPageViewContext: () => context,
}));

describe("bid history rows", () => {
  it("shows the masked paddle on screen and reads it as its ending", () => {
    render(<LotBidHistory />);
    const masked = screen.getByText("Paddle ••47");
    expect(masked.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText("Paddle ending 47").className).toContain("sr-only");
    expect(screen.getByText("Paddle ••07")).toBeTruthy();
    expect(screen.getByText("Paddle ending 07")).toBeTruthy();
  });

  it("keeps You for the viewer and says Online bidder when there is no paddle", () => {
    render(<LotBidHistory />);
    fireEvent.click(screen.getByRole("button", { name: "See all 4 bids", hidden: true }));
    expect(screen.getByText("You")).toBeTruthy();
    expect(screen.getByText("Online bidder")).toBeTruthy();
    expect(screen.queryByText("Bidder")).toBeNull();
  });

  it("keeps the channel and the relative time on the row", () => {
    render(<LotBidHistory />);
    expect(screen.getByText("Online · 1 min ago")).toBeTruthy();
    expect(screen.getByText("Phone · 2 min ago")).toBeTruthy();
  });
});
