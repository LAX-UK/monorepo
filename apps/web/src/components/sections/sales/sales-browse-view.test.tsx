import { SalesBrowseView } from "@/components/sections/sales/sales-browse-view";
import type { SalesBrowsePageData } from "@/lib/marketing/load-sales-browse-page";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/sections/sales/featured-auctions-grid", () => ({
  FeaturedAuctionsGrid: () => <div data-testid="featured" />,
}));
vi.mock("@/components/sections/sales/sales-primary-tabs", () => ({
  SalesPrimaryTabs: () => <div data-testid="tabs" />,
}));
vi.mock("@/components/sections/sales/sales-calendar-browse", () => ({
  SalesCalendarBrowse: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/sections/sales/sales-calendar-pagination", () => ({
  SalesCalendarPagination: () => null,
}));
vi.mock("@/components/sections/sales/sales-browse-results", () => ({
  SalesBrowseResults: () => <div data-testid="list" />,
}));
vi.mock("@auction/marketing-ui/motion/index", () => ({
  MarketingSectionReveal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

function data(over: { session: boolean; featured?: number }): SalesBrowsePageData {
  return {
    crumbText: "{}",
    listLdText: null,
    vm: {
      session: over.session ? { id: "u1" } : null,
      featuredVms: Array.from({ length: over.featured ?? 0 }, (_, i) => ({ id: `f${i}` })),
      listState: "results",
      showBrowseControls: true,
      tabs: [],
      calendarState: {},
    },
  } as unknown as SalesBrowsePageData;
}

describe("SalesBrowseView", () => {
  it("is titled Auctions, with the trail inside the title", () => {
    render(<SalesBrowseView {...data({ session: true })} />);
    expect(screen.getByRole("heading", { level: 1, name: "Auctions" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Calendar" })).not.toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(nav.querySelector("[aria-current='page']")).toHaveTextContent("Auctions");
  });

  it("invites a signed-out visitor with one quiet line, not a promo box", () => {
    render(<SalesBrowseView {...data({ session: false })} />);
    expect(screen.getByTestId("sales-sign-in-line")).toBeInTheDocument();
    expect(screen.queryByText("Ready to bid?")).not.toBeInTheDocument();
    expect(screen.getByTestId("list")).toBeInTheDocument();
  });

  it("shows a signed-in visitor no invitation", () => {
    render(<SalesBrowseView {...data({ session: true })} />);
    expect(screen.queryByTestId("sales-sign-in-line")).not.toBeInTheDocument();
    expect(screen.queryByText("Ready to bid?")).not.toBeInTheDocument();
  });

  it("keeps the featured sales under the title when there are any", () => {
    const { rerender } = render(<SalesBrowseView {...data({ session: true, featured: 2 })} />);
    expect(screen.getByTestId("featured")).toBeInTheDocument();
    rerender(<SalesBrowseView {...data({ session: true, featured: 0 })} />);
    expect(screen.queryByTestId("featured")).not.toBeInTheDocument();
  });
});
