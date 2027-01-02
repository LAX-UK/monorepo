import type { LotRailCardVM } from "@/components/sections/artwork/artwork-view-models";
import type { HomeLotCard } from "@/lib/home-sections/types";
import type { CatalogLotVM } from "@auction/types";
import { describe, expect, it } from "vitest";
import { lotQuickLookFromHomeLot } from "./home-lot-quick-look";
import { lotQuickLookFromLot, lotQuickLookFromRailCard } from "./mappers";

describe("quick look of a lot run on ATG", () => {
  it("says where it is bid on, and marks it bid on elsewhere (external)", () => {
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
      status: "ended",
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

  it("marks Watch closed once bidding has closed, and only then", () => {
    const rail = { atgLine: { label: "Sold", value: "£9,200 hammer" }, watchClosed: true };
    expect(lotQuickLookFromRailCard(rail as unknown as LotRailCardVM).watchClosed).toBe(true);
    const home = (watchable: boolean) =>
      lotQuickLookFromHomeLot({
        image: { src: null },
        line: { external: true },
        watchable,
      } as unknown as HomeLotCard);
    expect(home(true).watchClosed).toBeUndefined();
    expect(home(false).watchClosed).toBe(true);
    const lot = (over: Partial<CatalogLotVM>) =>
      lotQuickLookFromLot({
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
        atgSaleState: "live",
        ...over,
      } as unknown as CatalogLotVM);
    expect(lot({}).watchClosed).toBeUndefined();
    expect(lot({ status: "ended", atgClosed: true }).watchClosed).toBe(true);
  });
});
