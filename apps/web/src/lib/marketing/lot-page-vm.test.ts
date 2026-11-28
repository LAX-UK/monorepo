import { buildArtworkPageAccordionBlocks } from "@/lib/marketing/artwork/build-artwork-accordion-blocks";
import type { LotPageSecondaryData, LotPageShellData } from "@/lib/marketing/lot-page-data.service";
import { buildLotPageViewModel } from "@/lib/marketing/lot-page-vm";
import type { Lot, Sale } from "@auction/types";
import { describe, expect, it } from "vitest";

const baseSale: Sale = {
  id: "sale-1",
  title: "Evening Sale",
  description: "Curated highlights",
  coverImages: ["https://cdn/image.jpg"],
  categoryId: null,
  deliveryMode: "online",
  allowOnlineBidsBeforeGoLive: true,
  streamUrl: null,
  heroPresentation: "cover",
  heroVideoUrl: null,
  locationName: null,
  locationAddress: null,
  locationMapUrl: null,
  locationAddressLine1: null,
  locationAddressLine2: null,
  locationCity: null,
  locationCounty: null,
  locationPostcode: null,
  locationCountry: null,
  status: "active",
  startTime: new Date("2026-06-01T18:00:00Z"),
  endTime: new Date("2026-06-01T21:00:00Z"),
  previewStartTime: null,
  timeZone: "Europe/London",
  buyerPremiumRate: "0.25",
  buyerPremiumTiers: null,
  terms: null,
  createdBy: "admin-1",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const baseLot: Lot = {
  id: "lot-1",
  saleId: "sale-1",
  lotNumber: 7,
  sellerId: "seller-1",
  title: "Untitled Study",
  description: null,
  medium: "Oil on canvas",
  dimensions: null,
  images: ["https://cdn/lot.jpg"],
  categoryId: "cat-1",
  auctionType: "english",
  startingPrice: "100",
  reservePrice: null,
  buyNowPrice: null,
  currentPrice: "450",
  buyerPremiumRate: "0.25",
  minBidIncrement: "10",
  dutchDecrementAmount: null,
  dutchDecrementIntervalMs: 60_000,
  dutchLastDecrementAt: null,
  startTime: new Date("2026-06-01T18:00:00Z"),
  endTime: new Date("2026-06-01T21:00:00Z"),
  status: "active",
  winnerId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  marketingDetails: {
    estimate: { low: "500", high: "800", currency: "USD" },
  },
};

const shell: LotPageShellData = {
  auction: baseLot,
  session: null,
  seller: null,
  catalogArtist: null,
  relatedRaw: [],
  watchlist: [],
  saleBundle: { sale: baseSale, lots: [baseLot] },
  kycSummary: null,
  kycUnavailable: false,
  lotDocuments: [],
  watcherCount: 0,
};

const secondary: LotPageSecondaryData = {
  actingCtx: {
    acting: null,
    memberships: [],
    impersonation: null,
    needsRestore: false,
  },
  mySaleRegs: [],
  buyerConditionReportRequest: null,
  telephoneBookingForOnsite: null,
  initialSaleroomStatus: { status: "none", currentLotId: null },
  orgModuleEnabled: false,
  bidAuthority: null,
};

describe("buildLotPageViewModel", () => {
  it("builds without throwing for minimal online lot shell", () => {
    const vm = buildLotPageViewModel({
      shell,
      secondary,
      searchParams: {},
      serverNow: Date.parse("2026-01-15T12:00:00Z"),
      marketingBlocksFor: buildArtworkPageAccordionBlocks,
    });

    expect(vm.auction.id).toBe("lot-1");
    expect(vm.lotNavVM.saleTitle).toBe("Evening Sale");
    expect(vm.summarySeed.title).toBe("Untitled Study");
    expect(vm.marketingBlocks.length).toBeGreaterThan(0);
  });

  it("keeps SSR bid bar active for a hybrid lot live in saleroom past end time", () => {
    const hybridSale: Sale = { ...baseSale, deliveryMode: "hybrid" };
    const onBlockLot: Lot = {
      ...baseLot,
      startTime: new Date("2026-06-01T18:00:00Z"),
      endTime: new Date("2026-06-01T21:00:00Z"),
      status: "active",
    };

    const vm = buildLotPageViewModel({
      shell: {
        ...shell,
        auction: onBlockLot,
        saleBundle: { sale: hybridSale, lots: [onBlockLot] },
      },
      secondary: {
        ...secondary,
        initialSaleroomStatus: { status: "live", currentLotId: "lot-1" },
      },
      searchParams: {},
      // Well past the catalog end time — clerk session still running.
      serverNow: Date.parse("2026-06-02T12:00:00Z"),
      marketingBlocksFor: buildArtworkPageAccordionBlocks,
    });

    expect(vm.lotTimerState.kind).toBe("closed");
  });
});

describe("buildLotPageViewModel for a lot run on ATG", () => {
  const atgLot: Lot = {
    ...baseLot,
    status: "draft",
    atgSaleState: "live",
    atgClosed: false,
  };
  const atgSale = {
    ...baseSale,
    status: "draft",
    sellingPlatform: "atg",
    atgAuctionState: "live",
    atgDistribution: "public_marketplace",
    deliveryMode: "onsite",
  } as Sale;
  const build = (over: Partial<LotPageShellData>) =>
    buildLotPageViewModel({
      shell: { ...shell, ...over },
      secondary,
      searchParams: {},
      serverNow: Date.parse("2026-06-01T19:00:00Z"),
      marketingBlocksFor: buildArtworkPageAccordionBlocks,
    });

  it("takes its state from the sale and its phase when the sale loaded", () => {
    const vm = build({ auction: atgLot, saleBundle: { sale: atgSale, lots: [atgLot] } });
    expect(vm.atgLot?.phase).toBe("live");
    expect(vm.atgLot?.result).toEqual({ kind: "open" });
  });

  it("still shows the ATG panel, never LAX bidding, when the sale did not load", () => {
    const vm = build({ auction: atgLot, saleBundle: null });
    expect(vm.atgLot).not.toBeNull();
    expect(vm.atgLot?.phase).toBeNull();
    expect(vm.atgLot?.badge.label).toBe("On LAX Auctions");
    expect(vm.atgLot?.lot).toMatchObject({ id: "lot-1", result: { kind: "open" } });
  });

  it("keeps the result of a closed lot when the sale did not load", () => {
    const sold: Lot = {
      ...atgLot,
      atgSaleState: "ended",
      atgClosed: true,
      atgSold: true,
      atgHammerPrice: "9200.00",
    };
    const vm = build({ auction: sold, saleBundle: null });
    expect(vm.atgLot?.result).toEqual({ kind: "sold", hammerPrice: "9200.00" });
    expect(vm.atgLot?.badge.label).toBe("Sold");
  });

  it("makes no offer in structured data when the sale did not load", () => {
    const vm = build({ auction: atgLot, saleBundle: null });
    expect(vm.jsonLdText).not.toContain('"offers"');
  });

  it("is not an ATG lot without the tags and without an ATG sale", () => {
    expect(build({}).atgLot).toBeNull();
  });
});
