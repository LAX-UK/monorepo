import { SaleMobileSummaryBar } from "@/components/marketing/sale-mobile-summary-bar";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/context/saleroom-live-provider", () => ({ useSaleroomLive: () => null }));
vi.mock("@/components/marketing/marketing-sticky-bid-bar", () => ({
  MarketingStickyBidBar: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const base = {
  start: new Date("2026-11-29T18:00:00Z"),
  end: new Date("2026-12-13T19:00:00Z"),
  status: "active" as const,
  saleTitle: "Sale",
  liveLotsCount: 2,
};

describe("SaleMobileSummaryBar", () => {
  it("says Live sale with a clock and the active lots for an ordinary live sale", () => {
    render(<SaleMobileSummaryBar {...base} />);
    expect(screen.getByText("Live sale")).toBeInTheDocument();
    expect(screen.getByText("2 lots active")).toBeInTheDocument();
  });

  it("shows the phase pill instead, with no clock or active lots, once an ATG sale is closing", () => {
    const { container } = render(
      <SaleMobileSummaryBar {...base} statusPill={{ label: "Closing now", dot: true }} />,
    );
    expect(screen.getByText("Closing now")).toBeInTheDocument();
    expect(screen.queryByText("Live sale")).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/lots active/);
    expect(screen.getByRole("link", { name: "View lots" })).toHaveAttribute("href", "#catalog");
  });
});
