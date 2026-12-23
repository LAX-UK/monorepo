import { LotBidEntry, type LotBidEntryProps } from "@/components/lot-page/bid/lot-bid-entry";
import type { BiddingAccount } from "@/lib/bid/bidding-account";
import type { ResolvedLotAction } from "@auction/domain";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const view = vi.hoisted(() => ({ action: "register" as string, nextBid: "500" }));

vi.mock("@/components/bid/use-bidding-account-freshness", () => ({
  useBiddingAccountFreshness: () => undefined,
}));
vi.mock("@/components/lot-page/bid/use-viewer-announcements", () => ({
  useViewerAnnouncements: () => undefined,
}));
vi.mock("@/components/lot-page/bid/use-open-bid-from-link", () => ({
  useOpenBidFromLink: () => undefined,
}));
vi.mock("@/components/lot-page/bid/bid-dialog.lazy", () => ({
  LazyLotBidDialog: () => null,
  usePreloadBidDialogWhenIdle: () => undefined,
}));
vi.mock("@/components/lot-page/lot-announcer", () => ({ useAnnounce: () => vi.fn() }));
vi.mock("@/components/lot-page/lot-phone-bar", () => ({ LotPhoneBar: () => null }));
vi.mock("@/lib/lot-page/phone-bar", () => ({ buildPhoneBarSummary: () => null }));
vi.mock("@/components/lot-page/bid/lot-bid-blocker", () => ({
  LotBidBlocker: ({ presentation }: { presentation: { title: string } }) => (
    <p data-testid="blocked">{presentation.title}</p>
  ),
}));
vi.mock("@/components/lot-page/bid/bid-entry-controls", () => ({
  BidEntryControls: () => <p data-testid="controls">Register to bid</p>,
  BidControlButton: () => null,
}));
vi.mock("@/components/bid/switch-to-personal-button", () => ({
  SwitchToPersonalButton: () => null,
}));
vi.mock("@/lib/legal-entity/acting-context.actions", () => ({
  switchActingLegalEntity: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@/lib/connection/use-live-connection", () => ({
  useLiveConnection: () => ({ biddingAllowed: true }),
}));
vi.mock("@/lib/context/lot-bid-history-provider", () => ({
  useLotBidHistory: () => ({ snapshot: { status: "active" }, applyOwnBid: vi.fn() }),
}));
vi.mock("@/lib/context/lot-ports", () => ({
  useLotPorts: () => ({ bidWriter: {}, absenteeBidWriter: {} }),
}));
vi.mock("@/lib/context/saleroom-live-provider", () => ({ useSaleroomLive: () => null }));
vi.mock("@/components/lot-page/lot-page-view-context", () => ({
  useLotPageViewContext: () => ({
    live: true,
    view: { action: view.action, lifecycle: "live", rows: [] },
    currentPrice: "400",
    nextBid: view.nextBid,
    viewer: { position: "none", agentLimitLeft: null },
    nowMs: 0,
  }),
}));

const organisation = (over: object): BiddingAccount =>
  ({ kind: "organisation", name: "Harrington Advisors", ...over }) as BiddingAccount;

function props(biddingAccount: BiddingAccount, user: object = {}): LotBidEntryProps {
  return {
    auction: {
      id: "lot-1",
      auctionType: "english",
      startingPrice: "100",
      minBidIncrement: "10",
      lotNumber: 1,
      title: "T",
      marketingDetails: {},
    },
    artistName: null,
    buyersPremium: null,
    gate: {
      sessionUser: { id: "u1", email: "a@b.c", name: "A", role: "client", ...user },
      loginNextPath: "/lot/t/lot-1",
      isOwnLot: false,
      actingLegalEntityId: "le-1",
      biddingAccount,
      kycBidGate: null,
      saleRegistrationBidGate: null,
      strictBidEligibilityEnabled: false,
      orgModuleEnabled: true,
      saleRegistrationPath: "/sales/s/sale-1",
      unsupportedAuctionMode: false,
    },
  } as unknown as LotBidEntryProps;
}

const paused = organisation({
  allowed: false,
  reason: "organisation_state",
  state: "restricted",
  canSwitchToPersonal: true,
});
const noGrant = organisation({
  allowed: false,
  reason: "authorisation_required",
  canSwitchToPersonal: true,
});
const overLimit = organisation({ allowed: true, bidLimit: 100 });

function show(action: ResolvedLotAction, account: BiddingAccount, user?: object) {
  view.action = action;
  render(<LotBidEntry {...props(account, user)} />);
}

describe("LotBidEntry", () => {
  beforeEach(() => {
    view.action = "register";
    view.nextBid = "500";
  });

  it("tells a paused organisation's agent why, in place of Register to bid", () => {
    show("register", paused);
    expect(screen.getByTestId("blocked")).toHaveTextContent(
      "Bidding for Harrington Advisors is paused",
    );
    expect(screen.queryByTestId("controls")).not.toBeInTheDocument();
  });

  it("still offers Register to bid to an agent with no authorisation yet, as the server does", () => {
    show("register", noGrant);
    expect(screen.getByTestId("controls")).toBeInTheDocument();
    expect(screen.queryByTestId("blocked")).not.toBeInTheDocument();
  });

  it("does not hold registering back for a next bid above the agent's limit", () => {
    show("register", overLimit);
    expect(screen.getByTestId("controls")).toBeInTheDocument();
  });

  it("does stop a bid above the agent's limit", () => {
    show("bid", overLimit);
    expect(screen.getByTestId("blocked")).toHaveTextContent("This lot is above your limit");
  });

  it("offers no register step to a suspended account", () => {
    show("register", { kind: "personal", hasOrganisations: false }, { suspended: true });
    expect(screen.getByTestId("blocked")).toHaveTextContent("Account suspended");
  });
});
