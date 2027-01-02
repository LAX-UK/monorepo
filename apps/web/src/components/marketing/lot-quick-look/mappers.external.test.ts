import type { LotRailCardVM } from "@/components/sections/artwork/artwork-view-models";
import type { HomeLotCard } from "@/lib/home-sections/types";
import type { CatalogLotVM } from "@auction/types";
import { describe, expect, it } from "vitest";
import { mergeLotQuickLookEnrichment } from "./fetch-lot-quick-look-enrichment.client";
import { lotQuickLookFromHomeLot } from "./home-lot-quick-look";
import { lotQuickLookFromLot, lotQuickLookFromRailCard } from "./mappers";
import type { LotQuickLookVM } from "./types";

describe("quick look of a lot run on ATG", () => {
  it("says where it is bid on, and offers no Bid (external)", () => {
    const rail = {
      id: "l1",
      href: "/lot/x/l1",
      imageUrl: null,
      lotNumber: 1,
      title: "Screenprint",
      artistName: null,
      estimateLine: "£4,500 – £6,500",
      saleId: "s",
      sellerId: "u",
      deliveryMode: "online",
      atgLine: { label: "Bidding", value: "On ATG", outbound: true },
    } as LotRailCardVM;
    const vm = lotQuickLookFromRailCard(rail, { status: "active" } as never);
    expect(vm).toMatchObject({
      external: true,
      status: "active",
      currentBidLabel: "Bidding",
      currentBidValue: "On ATG",
      currentBidOutbound: true,
    });
    expect(vm.endTime).toBeUndefined();
  });

  it("marks the home and catalogue forms too, and leaves other lots alone", () => {
    const home = {
      id: "l",
      href: "/",
      title: "t",
      artistName: null,
      status: "active",
      lotLabel: "Lot 1",
      estimate: null,
      image: { src: null },
      line: { label: "Starting bid", value: "£3,000" },
    } as unknown as HomeLotCard;
    const external = { ...home, line: { ...home.line, external: true } } as HomeLotCard;
    expect(lotQuickLookFromHomeLot(external).external).toBe(true);
    expect(lotQuickLookFromHomeLot(home).external).toBeUndefined();
    const lot = {
      id: "l",
      title: "t",
      images: [],
      imageAlts: [],
      status: "active",
      currentPrice: "1",
      startingPrice: "1",
      auctionType: "english",
      marketingDetails: {},
      medium: null,
    } as unknown as CatalogLotVM;
    expect(lotQuickLookFromLot({ ...lot, atgSaleState: "live" }).external).toBe(true);
    expect(lotQuickLookFromLot(lot).external).toBeUndefined();
  });

  it("marks a rail card ended once bidding on it has closed", () => {
    const card = { atgLine: { label: "Sold", value: "Sold" }, closed: "ended" };
    const vm = lotQuickLookFromRailCard(card as unknown as LotRailCardVM);
    expect(vm.status).toBe("ended");
  });

  it("keeps the card's status when the lot's own read still holds LAX's draft", () => {
    const vm = { id: "l", external: true, status: "ended" } as LotQuickLookVM;
    expect(mergeLotQuickLookEnrichment(vm, { status: "draft" }).status).toBe("ended");
    const own = { id: "l", status: "scheduled" } as LotQuickLookVM;
    expect(mergeLotQuickLookEnrichment(own, { status: "active" }).status).toBe("active");
  });
});
