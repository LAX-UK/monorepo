import {
  mapSaleToAgendaItemVM,
  mapSaleToAuctionRowVM,
  mapSaleToCalendarGridCardVM,
  mapSaleToFeaturedAuctionCardVM,
} from "@/components/sections/sales/sales-view-models";
import { saleListRow } from "@/lib/sale-list-row";
import type { Lot, Sale } from "@auction/types";
import { toSaleCountdownEndIso } from "@auction/validators";
import { describe, expect, it } from "vitest";

function makeSale(overrides: Partial<Sale> = {}): Sale {
  const start = new Date("2026-04-09T10:00:00Z");
  const end = new Date("2026-04-16T18:00:00Z");
  return {
    id: "s1",
    title: "Spring Sale",
    description: null,
    coverImages: [],
    categoryId: null,
    deliveryMode: "online",
    allowOnlineBidsBeforeGoLive: false,
    streamUrl: null,
    heroPresentation: "cover",
    heroVideoUrl: null,
    locationName: "London",
    locationAddress: null,
    locationMapUrl: null,
    locationAddressLine1: null,
    locationAddressLine2: null,
    locationCity: null,
    locationCounty: null,
    locationPostcode: null,
    locationCountry: null,
    status: "scheduled",
    startTime: start,
    endTime: end,
    previewStartTime: null,
    timeZone: "Europe/London",
    buyerPremiumRate: "0",
    buyerPremiumTiers: null,
    terms: null,
    createdAt: start,
    updatedAt: start,
    ...overrides,
  };
}

describe("mapSaleToCalendarGridCardVM", () => {
  it("extends featured VM with itemsLabel, lotsHref, and register flag", () => {
    const sale = makeSale();
    const lots: Lot[] = [{ id: "l1" } as Lot, { id: "l2" } as Lot];
    const vm = mapSaleToCalendarGridCardVM(saleListRow(sale, lots), { showRegisterButton: true });
    expect(vm.itemsLabel).toBe("2 lots");
    expect(vm.lotsHref).toMatch(/spring-sale/i);
    expect(vm.showRegisterButton).toBe(true);
    expect(vm.auctionTypeLabel).toBe("Online auction");
    expect(vm.title).toBe("Spring Sale");
  });

  it("omits countdown when sale is not active", () => {
    const sale = makeSale({ status: "scheduled" });
    const vm = mapSaleToCalendarGridCardVM(saleListRow(sale, []), { showRegisterButton: false });
    expect(vm.countdownEndIso).toBeUndefined();
  });

  it("uses lotCount from row instead of preview lots.length", () => {
    const sale = makeSale();
    const previewLots: Lot[] = [
      { id: "l1" } as Lot,
      { id: "l2" } as Lot,
      { id: "l3" } as Lot,
      { id: "l4" } as Lot,
    ];
    const vm = mapSaleToCalendarGridCardVM(saleListRow(sale, previewLots, 15), {
      showRegisterButton: false,
    });
    expect(vm.itemsLabel).toBe("15 lots");
  });
});

describe("mapSaleToAuctionRowVM", () => {
  it("uses lotCount from row instead of preview lots.length", () => {
    const sale = makeSale();
    const previewLots: Lot[] = Array.from({ length: 4 }, (_, i) => ({ id: `l${i}` }) as Lot);
    const vm = mapSaleToAuctionRowVM(saleListRow(sale, previewLots, 20), {
      showRegisterButton: false,
    });
    expect(vm.itemsLabel).toBe("20 lots");
  });

  it("falls back to lots.length when lotCount matches preview length", () => {
    const sale = makeSale();
    const lots: Lot[] = [{ id: "l1" } as Lot];
    const vm = mapSaleToAuctionRowVM(saleListRow(sale, lots), { showRegisterButton: false });
    expect(vm.itemsLabel).toBe("1 lot");
  });
});

describe("mapSaleToAgendaItemVM", () => {
  it("uses row lotCount instead of preview lots.length", () => {
    const sale = makeSale();
    const previewLots: Lot[] = Array.from({ length: 4 }, (_, i) => ({ id: `l${i}` }) as Lot);
    const vm = mapSaleToAgendaItemVM(saleListRow(sale, previewLots, 10));
    expect(vm.itemsLabel).toBe("10 lots");
  });
});

describe("mapSaleToFeaturedAuctionCardVM", () => {
  it("includes itemsLabel derived from lotCount", () => {
    const sale = makeSale();
    const previewLots: Lot[] = Array.from({ length: 4 }, (_, i) => ({ id: `l${i}` }) as Lot);
    const vm = mapSaleToFeaturedAuctionCardVM(saleListRow(sale, previewLots, 8));
    expect(vm.itemsLabel).toBe("8 lots");
  });

  it("falls back to lots.length when lotCount omitted", () => {
    const sale = makeSale();
    const lots: Lot[] = [{ id: "l1" } as Lot, { id: "l2" } as Lot];
    const vm = mapSaleToFeaturedAuctionCardVM(saleListRow(sale, lots));
    expect(vm.itemsLabel).toBe("2 lots");
  });
});

describe("saleroom past-end countdown suppression", () => {
  it("omits countdown for active hybrid sales past scheduled end", () => {
    const sale = makeSale({
      status: "active",
      deliveryMode: "hybrid",
      endTime: new Date("2026-04-01T10:00:00Z"),
    });
    const now = new Date("2026-04-09T10:00:00Z");
    const vm = mapSaleToCalendarGridCardVM(saleListRow(sale, []), { showRegisterButton: false });
    expect(
      toSaleCountdownEndIso(
        { status: sale.status, endTime: sale.endTime, deliveryMode: sale.deliveryMode },
        { now },
      ),
    ).toBeUndefined();
    expect(vm.countdownEndIso).toBeUndefined();
  });

  it("keeps countdown for active online sales past scheduled end", () => {
    const sale = makeSale({
      status: "active",
      deliveryMode: "online",
      endTime: new Date("2026-04-01T10:00:00Z"),
    });
    const now = new Date("2026-04-09T10:00:00Z");
    expect(
      toSaleCountdownEndIso(
        { status: sale.status, endTime: sale.endTime, deliveryMode: sale.deliveryMode },
        { now },
      ),
    ).toBe("2026-04-01T10:00:00.000Z");
  });
});

describe("ATG-owned sales on calendar cards", () => {
  const past = new Date(Date.now() - 86_400_000);

  it("shows live and ended ATG sales instead of the LAX draft status", () => {
    const live = makeSale({
      status: "draft",
      sellingPlatform: "atg",
      atgDistribution: "public_marketplace",
      atgAuctionState: "live",
      startTime: past,
    });
    const ended = { ...live, atgAuctionState: "ended" as const };
    const row = saleListRow(live, []);

    expect(mapSaleToCalendarGridCardVM(row, { showRegisterButton: false }).status).toBe("active");
    expect(mapSaleToAuctionRowVM(row, { showRegisterButton: false }).status).toBe("active");
    expect(mapSaleToAgendaItemVM(row).status).toBe("active");
    expect(mapSaleToFeaturedAuctionCardVM(saleListRow(ended, [])).status).toBe("ended");
  });

  it("gives sales whose lots are closing or closed their pill, in every view", () => {
    const closing = makeSale({
      status: "draft",
      sellingPlatform: "atg",
      atgDistribution: "public_marketplace",
      atgAuctionState: "live",
      startTime: new Date(Date.now() - 10 * 86_400_000),
      endTime: new Date(Date.now() - 3_600_000),
    });
    const finished = { ...closing, atgBiddingClosed: true };
    const rows = (sale: typeof closing) => saleListRow(sale, []);
    expect(
      mapSaleToCalendarGridCardVM(rows(closing), { showRegisterButton: false }).statePill,
    ).toEqual({
      label: "Closing now",
      dot: true,
    });
    expect(mapSaleToAuctionRowVM(rows(finished), { showRegisterButton: false }).statePill).toEqual({
      label: "Bidding closed",
      dot: false,
    });
    expect(mapSaleToAgendaItemVM(rows(closing)).statePill?.label).toBe("Closing now");
    expect(mapSaleToFeaturedAuctionCardVM(rows(finished)).statePill?.label).toBe("Bidding closed");
  });

  it("names the platform in a chip on every card, except while the pill already says it", () => {
    const base = makeSale({
      status: "draft",
      sellingPlatform: "atg",
      atgDistribution: "public_marketplace",
      atgAuctionState: "live",
      startTime: new Date(Date.now() - 10 * 86_400_000),
      endTime: new Date(Date.now() + 86_400_000),
    });
    const upcoming = {
      ...base,
      startTime: new Date(Date.now() + 86_400_000),
      endTime: new Date(Date.now() + 5 * 86_400_000),
    };
    const closing = { ...base, endTime: new Date(Date.now() - 3_600_000) };
    const ended = { ...base, atgAuctionState: "ended" as const };
    const markerOf = (sale: typeof base) => {
      const row = saleListRow(sale, []);
      return [
        mapSaleToCalendarGridCardVM(row, { showRegisterButton: false }).platformMarker,
        mapSaleToAuctionRowVM(row, { showRegisterButton: false }).platformMarker,
        mapSaleToFeaturedAuctionCardVM(row).platformMarker,
      ];
    };
    expect(markerOf(base)).toEqual([undefined, undefined, undefined]);
    for (const sale of [upcoming, closing, ended]) {
      expect(markerOf(sale)).toEqual(["Bidding on ATG", "Bidding on ATG", "Bidding on ATG"]);
    }
  });

  it("gives a sale LAX runs no chip: its own bidding is unlabelled", () => {
    const row = saleListRow(makeSale({ status: "active" }), []);
    expect(
      mapSaleToCalendarGridCardVM(row, { showRegisterButton: false }).platformMarker,
    ).toBeUndefined();
  });

  it("gives a sale still taking bids the neutral Live pill, with no clock to follow", () => {
    const live = makeSale({
      status: "draft",
      sellingPlatform: "atg",
      atgDistribution: "public_marketplace",
      atgAuctionState: "live",
      startTime: new Date(Date.now() - 86_400_000),
      endTime: new Date(Date.now() + 86_400_000),
    });
    expect(mapSaleToAgendaItemVM(saleListRow(live, [])).statePill).toEqual({
      label: "Live on ATG",
      dot: true,
    });
  });
});
