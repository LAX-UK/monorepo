import type { Lot } from "@auction/types";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PastAuctionCard } from "./past-auction-card";

vi.mock("@/components/ui/media-image.server", () => ({
  MediaImage: () => <div data-testid="media" />,
}));

const lot = {
  id: "lot-1",
  title: "Harbour at dusk",
  status: "ended",
  images: ["https://example.test/a.jpg"],
  endTime: new Date("2026-03-04T12:00:00Z"),
  currentPrice: 1200,
  hasWinner: true,
  lotNumber: 7,
} as unknown as Lot;

describe("PastAuctionCard", () => {
  it("shows the result as a kit status badge", () => {
    render(<PastAuctionCard auction={lot} sellerName="Seller" href="/lots/lot-1" />);
    const badge = screen.getByText("Sold").closest("[data-tone]");
    expect(badge).toHaveAttribute("data-tone", "success");
    expect(badge?.className).toContain("rounded-[var(--lax-radius-badge");
  });

  it("sets captions at the 12px step, never the 8.8px literal", () => {
    const { container } = render(
      <PastAuctionCard auction={lot} sellerName="Seller" href="/lots/lot-1" />,
    );
    expect(container.innerHTML).not.toContain("text-[0.55rem]");
    expect(screen.getByText("Hammer price")).toHaveClass("text-lax-12");
  });
});
