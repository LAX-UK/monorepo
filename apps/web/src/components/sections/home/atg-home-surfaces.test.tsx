import { toEndingSoonLotCardVM, toHeroLotVM } from "@/components/sections/home/home-view-models";
import { LaxHeroLot } from "@/components/sections/home/lax-hero-lot";
import { UrgencyLotCard } from "@/components/sections/home/urgency-lot-card";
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
    startTime: new Date("2026-11-29T18:00:00Z"),
    endTime: new Date("2099-12-13T19:00:00Z"),
    marketingDetails: { estimate: { low: "6000", high: "8000", currency: "GBP" } },
    ...extra,
  }) as unknown as Lot;

const atgLot = lot({ atgSaleState: "live", atgClosed: false });

describe("the home urgency tile for a lot run on ATG", () => {
  const props = { isAuthenticated: false, watchedLotIds: [], loginNextPath: "/" } as const;

  it("offers View lot, not Bid", () => {
    render(<UrgencyLotCard variant="liveNow" item={toEndingSoonLotCardVM(atgLot)} {...props} />);
    expect(screen.getByRole("link", { name: "View lot" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Bid" })).not.toBeInTheDocument();
  });

  it("offers View lot on an upcoming strip, for a lot LAX runs too", () => {
    render(<UrgencyLotCard variant="upcoming" item={toEndingSoonLotCardVM(lot())} {...props} />);
    expect(screen.getByRole("link", { name: "View lot" })).toBeInTheDocument();
  });

  it("still offers Bid for a live lot LAX runs", () => {
    render(<UrgencyLotCard variant="liveNow" item={toEndingSoonLotCardVM(lot())} {...props} />);
    expect(screen.getByRole("link", { name: "Bid" })).toBeInTheDocument();
  });

  it("shows the estimate in whole pounds", () => {
    render(<UrgencyLotCard variant="liveNow" item={toEndingSoonLotCardVM(atgLot)} {...props} />);
    expect(screen.getByText("£6,000 – £8,000")).toBeInTheDocument();
  });
});

describe("the home hero for a lot run on ATG", () => {
  it("has one View lot button to the lot page, and no register, live stream, premium or live row", () => {
    const { container } = render(
      <LaxHeroLot lot={toHeroLotVM(atgLot, "Contemporary Art & Prints")} />,
    );
    expect(screen.getByRole("link", { name: /View lot/ })).toHaveAttribute("href");
    expect(screen.queryByText(/Register to Bid/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Join Live Stream/)).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/buyer'?s premium/i);
    expect(container.textContent).not.toMatch(/Auction in progress/i);
    expect(container.textContent).not.toContain("777");
  });

  it("keeps Register to Bid for a lot LAX runs", () => {
    render(<LaxHeroLot lot={toHeroLotVM(lot(), "Evening Sale")} />);
    expect(screen.getByText(/Register to Bid/)).toBeInTheDocument();
  });
});
