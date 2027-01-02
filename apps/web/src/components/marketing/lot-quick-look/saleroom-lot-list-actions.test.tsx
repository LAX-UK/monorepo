import type { SaleLotCardVM } from "@/components/sections/saleroom/view-models";
import type { LotCardBidSale } from "@/lib/lot-card/lot-card-bid-action";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LotQuickLookProvider } from "./lot-quick-look-context";
import { LotQuickLookDialog } from "./lot-quick-look-dialog";
import { SaleroomLotListActions } from "./saleroom-lot-list-actions";
import type { SaleroomQuickLookBid } from "./saleroom-lot-quick-look";

vi.mock("next/navigation", () => ({
  usePathname: () => "/sales/test/sale-1",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    replace: _r,
    prefetch: _p,
    children,
    ...rest
  }: { href: string; replace?: boolean; prefetch?: boolean; children?: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("./fetch-lot-quick-look-enrichment.client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fetch-lot-quick-look-enrichment.client")>()),
  fetchLotQuickLookEnrichment: vi.fn().mockResolvedValue(null),
}));
vi.mock("./lot-quick-look-viewer", () => ({ LotQuickLookViewer: () => null }));
vi.mock("./lot-quick-look-analytics", () => ({
  emitQuickLookOpen: vi.fn(),
  emitQuickLookDeckNav: vi.fn(),
  emitQuickLookCta: vi.fn(),
}));
vi.mock("./lot-quick-look-dialog.lazy", () => ({ preloadLotQuickLookDialog: vi.fn() }));
vi.mock("@/components/marketing/watchlist-heart-button", () => ({
  MarketingWatchlistHeart: () => null,
}));
vi.mock("@/components/ui/media-image", () => ({
  MediaImage: ({ alt }: { alt?: string }) => <div aria-label={alt} />,
}));

afterEach(cleanup);

const lot = {
  id: "lot-1",
  href: "/lot/test/lot-1",
  title: "Test Lot",
  lotNumber: 1,
  lotLabel: "Lot 1",
  imageUrl: "https://example.com/lot.jpg",
  imageAlt: "",
  displayStyle: "wall",
  estimateValue: "£1,000",
  currentBidLabel: "Current bid",
  currentBidValue: "£500",
  cardLine: { label: "Current bid", value: "£500", time: "none", startsAt: null, endsAt: null },
  bidsCountLabel: null,
  closingLabel: null,
  closingShort: null,
  isLive: true,
  viewerOwnsLot: false,
  artistOrMedium: "Artist",
  viewerIsWatching: false,
  status: "active",
  startTime: "2026-01-01T00:00:00.000Z",
  endTime: "2999-01-01T00:00:00.000Z",
} satisfies SaleLotCardVM;

const online: LotCardBidSale = { status: "active", deliveryMode: "online" };
const onsite: LotCardBidSale = { status: "active", deliveryMode: "onsite" };
const signedIn = { signedIn: true, register: null } as const;

function ListRow({ bid }: { bid: SaleroomQuickLookBid }) {
  return (
    <LotQuickLookProvider>
      <SaleroomLotListActions lot={lot} isAuthenticated bid={bid} />
      <LotQuickLookDialog />
    </LotQuickLookProvider>
  );
}

function openQuickLook() {
  fireEvent.click(screen.getByRole("button", { name: "Quick look at Test Lot" }));
  return screen.getByRole("dialog");
}

function bidLink(dialog: HTMLElement) {
  return within(dialog).queryByRole("link", { name: /^(Bid|Sign in to bid)/ });
}

describe("sale page list row quick look", () => {
  it("offers no Bid, Next bid or online Live badge on an in-room sale", () => {
    render(
      <ListRow
        bid={{ sale: onsite, viewer: signedIn, canParticipate: true, viewerMayTakePart: true }}
      />,
    );
    const dialog = openQuickLook();
    expect(bidLink(dialog)).toBeNull();
    expect(within(dialog).queryByText(/Next bid/i)).toBeNull();
    expect(within(dialog).queryByText(/^Live$/)).toBeNull();
  });

  it("draws no action while the viewer read is pending, then Bid once it lands", () => {
    const { rerender } = render(
      <ListRow
        bid={{ sale: online, viewer: null, canParticipate: true, viewerMayTakePart: true }}
      />,
    );
    const dialog = openQuickLook();
    expect(bidLink(dialog)).toBeNull();

    rerender(
      <ListRow
        bid={{ sale: online, viewer: signedIn, canParticipate: true, viewerMayTakePart: true }}
      />,
    );
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: /^Bid/ })).toBeVisible();
  });

  it("closes with Back to results, since the sale's catalogue is a results list", () => {
    render(
      <ListRow
        bid={{ sale: online, viewer: signedIn, canParticipate: true, viewerMayTakePart: true }}
      />,
    );
    expect(
      within(openQuickLook()).getByRole("button", { name: "Back to results" }),
    ).toBeInTheDocument();
  });

  it("offers no Bid to a viewer who cannot take part", () => {
    render(
      <ListRow
        bid={{ sale: online, viewer: signedIn, canParticipate: false, viewerMayTakePart: false }}
      />,
    );
    expect(bidLink(openQuickLook())).toBeNull();
  });
});
