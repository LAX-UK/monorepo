import { EditorsPickMarketingCard } from "@/components/sections/home/editors-picks-marketing/editors-pick-marketing-card";
import { toEditorsPickLotCardVM } from "@/components/sections/home/home-view-models";
import type { Lot } from "@auction/types";
import { render, screen } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/image", () => ({
  default: ({
    fill: _f,
    priority: _p,
    sizes: _s,
    ...props
  }: ComponentProps<"img"> & { fill?: boolean; priority?: boolean; sizes?: string }) => (
    // biome-ignore lint/a11y/useAltText: alt is supplied by the component under test.
    <img {...props} />
  ),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    prefetch: _prefetch,
    ...props
  }: { href: string; children: ReactNode; prefetch?: boolean }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const lot = (extra: Partial<Lot> = {}) =>
  ({
    id: "l1",
    saleId: "s1",
    lotNumber: 12,
    sellerId: "x",
    title: "Untitled",
    medium: "Oil",
    images: [],
    status: "active",
    auctionType: "english",
    startingPrice: "4000.00",
    currentPrice: "777.00",
    buyerPremiumRate: "0.25",
    startTime: new Date("2026-11-01T18:00:00Z"),
    endTime: new Date("2099-12-13T19:00:00Z"),
    marketingDetails: { estimate: { low: "6000", high: "8000", currency: "GBP" } },
    ...extra,
  }) as unknown as Lot;

const props = { isAuthenticated: false, watchedLotIds: [], loginNextPath: "/" } as const;

describe("an Editor's pick run on ATG", () => {
  const atgLot = lot({ atgSaleState: "live", atgClosed: false });

  it("says where it is bid on, with View lot and no heart or LAX price", () => {
    const { container } = render(
      <EditorsPickMarketingCard lot={toEditorsPickLotCardVM(atgLot)} {...props} />,
    );
    expect(screen.getByText("Bidding")).toBeInTheDocument();
    expect(screen.getByText("On LAX Auctions")).toBeInTheDocument();
    expect(screen.getByText("£6,000 – £8,000")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /View lot/i }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /watch/i })).not.toBeInTheDocument();
    expect(container.textContent).not.toContain("777");
  });

  it("says when it opens, not Bidding, before the sale starts", () => {
    const vm = toEditorsPickLotCardVM(
      lot({ atgSaleState: "live", startTime: new Date("2999-11-29T18:00:00Z") }),
    );
    expect(vm.atgLine).toEqual({ label: "On LAX Auctions", value: "Opens Fri 29 Nov 2999" });
    render(<EditorsPickMarketingCard lot={vm} {...props} />);
    expect(screen.queryByText("Bidding")).not.toBeInTheDocument();
    expect(screen.getByText("Opens Fri 29 Nov 2999")).toBeInTheDocument();
  });

  it("shows no price when it has no estimate", () => {
    const vm = toEditorsPickLotCardVM(lot({ atgSaleState: "live", marketingDetails: {} }));
    expect(vm.estimateValue).toBe("—");
    expect(vm.atgLine).toEqual({ label: "Bidding", value: "On LAX Auctions" });
  });

  it("keeps the heart and no ATG line for a lot LAX runs", () => {
    const vm = toEditorsPickLotCardVM(lot());
    expect(vm.atgLine).toBeUndefined();
    render(<EditorsPickMarketingCard lot={vm} {...props} />);
    expect(screen.queryByText(/On LAX Auctions/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /watch|save|favourite/i })).toBeInTheDocument();
  });
});
