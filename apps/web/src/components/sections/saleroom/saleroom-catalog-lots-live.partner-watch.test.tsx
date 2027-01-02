import { SaleroomCatalogLotsLiveIsland } from "@/components/sections/saleroom/saleroom-viewer-islands";
import type { SaleLotCardVM } from "@/components/sections/saleroom/view-models";
import { SIGNED_OUT_SALE_VIEWER, type SaleViewerVM } from "@/lib/marketing/sale-viewer";
import {
  replaceMarketingViewUrl,
  resetMarketingViewClientState,
} from "@/lib/preferences/view-url-store";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let viewer: SaleViewerVM;

vi.mock("@/components/sections/saleroom/sale-viewer-provider", () => ({
  useSaleViewer: () => viewer,
  useSaleViewerLoaded: () => true,
}));
vi.mock("@/lib/marketing/saleroom/sale-catalogue-live.client", () => ({
  useSaleCatalogueLive: () => null,
}));
vi.mock("@/lib/context/saleroom-live-provider", () => ({ useSaleroomLive: () => null }));
vi.mock("@/components/sections/saleroom/saleroom-live-lot-banner", () => ({
  SaleroomLiveLotBanner: () => null,
}));
vi.mock("@/components/lot-card/lot-card-bidder-state", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/lot-card/lot-card-bidder-state")>()),
  LotCardBidderState: () => null,
}));
vi.mock("@/components/lot-card/lot-card-quick-look", () => ({ LotCardQuickLook: () => null }));
vi.mock("@/components/marketing/lot-quick-look/lot-quick-look-trigger", () => ({
  LotQuickLookTrigger: () => null,
}));
vi.mock("@/components/marketing/watchlist-heart-button", () => ({
  MarketingWatchlistHeart: ({ lotId }: { lotId: string }) => (
    <button type="button" data-testid={`watchlist-${lotId}`} />
  ),
}));
vi.mock("next/image", () => ({
  default: (props: { alt: string }) => <img alt={props.alt} />,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

beforeEach(() => {
  resetMarketingViewClientState();
  window.history.replaceState({}, "", "/");
});

afterEach(() => {
  resetMarketingViewClientState();
});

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
  currentBidLabel: "Bidding",
  currentBidValue: "On ATG",
  cardLine: {
    label: "Bidding",
    value: "On ATG",
    time: "none",
    startsAt: null,
    endsAt: null,
    external: true,
  },
  bidsCountLabel: null,
  closingLabel: null,
  closingShort: null,
  isLive: false,
  viewerOwnsLot: false,
  artistOrMedium: "Artist",
  viewerIsWatching: false,
  status: "active",
  startTime: null,
  endTime: null,
} satisfies SaleLotCardVM;

const client: SaleViewerVM = {
  ...SIGNED_OUT_SALE_VIEWER,
  isAuthenticated: true,
  canParticipateAsBuyer: true,
};
const staff: SaleViewerVM = { ...client, canParticipateAsBuyer: false };

/** A sale run on ATG as the page draws it: read only here, for everyone. */
function draw(view: "grid" | "list") {
  replaceMarketingViewUrl(`/sales/test/sale-1?view=${view}`, view);
  render(
    <SaleroomCatalogLotsLiveIsland
      view={view}
      rows={[{ kind: "lot", key: lot.id, lot }]}
      saleForLifecycle={{
        status: "active",
        deliveryMode: "online",
        allowOnlineBidsBeforeGoLive: true,
      }}
      atgReadOnly
      registerToBidSale={false}
      saleHref="/sales/test/sale-1"
    />,
  );
}

describe.each(["grid", "list"] as const)("Watch on a sale run on ATG, %s view", (view) => {
  it.each([
    ["a signed-in client", client],
    ["a signed-out visitor", SIGNED_OUT_SALE_VIEWER],
  ])("shows the heart to %s", (_, who) => {
    viewer = who;
    draw(view);
    expect(screen.getByTestId("watchlist-lot-1")).toBeInTheDocument();
  });

  it("gives staff no heart", () => {
    viewer = staff;
    draw(view);
    expect(screen.queryByTestId("watchlist-lot-1")).toBeNull();
  });
});
