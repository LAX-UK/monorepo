import { DepartmentWorkCard } from "@/components/marketing/department/department-work-card";
import { HomeLot } from "@/components/sections/home/sections/home-lot";
import { AuthSessionContext, type AuthSessionContextValue } from "@/lib/auth/auth-session-provider";
import type { SessionUser } from "@/lib/data/contracts";
import type { HomeLotCard } from "@/lib/home-sections/types";
import type { Lot } from "@auction/types";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/marketing/watchlist-heart-button", () => ({
  MarketingWatchlistHeart: () => null,
}));
const quickLook = vi.hoisted(() => vi.fn((_props: unknown) => null));
vi.mock("@/components/lot-card/lot-card-quick-look", () => ({ LotCardQuickLook: quickLook }));
vi.mock("@/components/lot-card/lot-card-bidder-state", () => ({ LotCardBidderState: () => null }));
vi.mock("@/components/ui/media-image", () => ({ MediaImage: () => null }));

const STAFF = { id: "s1", email: "s@lax.test", name: "Staff", role: "staff" } as SessionUser;
const CLIENT = { id: "c1", email: "c@lax.test", name: "Client", role: "client" } as SessionUser;

function asViewer(user: SessionUser | null, pending = false) {
  const value: AuthSessionContextValue = { user, pending, refetch: vi.fn() };
  return ({ children }: { children: ReactNode }) => (
    <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>
  );
}

describe("home card, from the page's viewer read", () => {
  const card = {
    id: "l1",
    href: "/lot/x/l1",
    title: "Screenprint",
    artistName: "A. Painter",
    image: { src: null },
    displayStyle: "wall",
    watchable: true,
    status: "active",
    lotLabel: "Lot 7",
    estimate: null,
    line: { label: "Current bid", value: "£3,000", time: "none", startsAt: null, endsAt: null },
  } as unknown as HomeLotCard;

  it("offers a client Bid on an open online lot, and opens a quick look that may offer it", () => {
    render(
      <HomeLot
        lot={card}
        watch={{ isAuthenticated: true, watchedLotIds: [], canParticipate: true }}
      />,
    );
    expect(screen.getByText("Bid")).toBeInTheDocument();
    expect(quickLook.mock.lastCall?.[0]).toMatchObject({ options: { bidOffered: true } });
  });

  it("offers staff no Bid on the card or in its quick look", () => {
    render(
      <HomeLot
        lot={card}
        watch={{ isAuthenticated: true, watchedLotIds: [], canParticipate: false }}
      />,
    );
    expect(screen.queryByText("Bid")).toBeNull();
    expect(screen.queryByTestId("lot-card-action")).toBeNull();
    expect(quickLook.mock.lastCall?.[0]).toMatchObject({ options: { bidOffered: false } });
  });

  it("never offers Bid on an in-room lot", () => {
    render(
      <HomeLot
        lot={{ ...card, inRoomOnly: true }}
        watch={{ isAuthenticated: true, watchedLotIds: [], canParticipate: true }}
      />,
    );
    expect(screen.queryByText("Bid")).toBeNull();
  });
});

describe("department card (a cached page: the app session decides)", () => {
  const lot = {
    id: "l2",
    title: "Harbour",
    slug: "harbour",
    lotNumber: 3,
    images: [],
    status: "active",
    startTime: null,
    endTime: null,
    currency: "GBP",
    startingPrice: "100.00",
    currentPrice: "100.00",
  } as unknown as Lot;

  it("offers a client and a signed-out visitor Bid on an open lot", () => {
    for (const user of [CLIENT, null]) {
      const { unmount } = render(<DepartmentWorkCard lot={lot} />, { wrapper: asViewer(user) });
      expect(screen.getByText("Bid")).toBeInTheDocument();
      unmount();
    }
  });

  it("offers staff no Bid, and leaves no gap where it would be", () => {
    render(<DepartmentWorkCard lot={lot} />, { wrapper: asViewer(STAFF) });
    expect(screen.queryByText("Bid")).toBeNull();
    expect(screen.getByTestId("lot-card-action")).toBeEmptyDOMElement();
    expect(screen.getByTestId("lot-card-action")).toHaveClass("empty:hidden");
  });

  it("draws no action while the session is being read", () => {
    render(<DepartmentWorkCard lot={lot} />, { wrapper: asViewer(CLIENT, true) });
    expect(screen.queryByText("Bid")).toBeNull();
  });
});
