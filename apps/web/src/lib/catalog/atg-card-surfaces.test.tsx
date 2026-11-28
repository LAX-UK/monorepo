import {
  lotQuickLookFromLot,
  lotQuickLookFromLotCardVM,
  lotQuickLookFromRailCard,
} from "@/components/marketing/lot-quick-look/mappers";
import { LotStatusBadge, LotStatusTimer } from "@/components/marketing/lot-status-badge";
import { mapSiblingsToRailVM } from "@/components/sections/artwork/artwork-view-models";
import { toHeroLotVM, toLotCardVM } from "@/components/sections/home/home-view-models";
import { lotRowPriceText } from "@/lib/catalog/atg-lot-line";
import { lotPriceDisplay } from "@/lib/lot-price-display";
import { lotStatusBadgeProps } from "@/lib/presenters/lot-status-badge-props";
import type { Lot } from "@auction/types";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { mergeLotQuickLookEnrichment } from "../../components/marketing/lot-quick-look/fetch-lot-quick-look-enrichment.client";
import { lotQuickLookEnrichmentFromLot } from "../../components/marketing/lot-quick-look/lot-quick-look-enrichment";

const start = new Date("2026-11-29T18:00:00Z");
const end = new Date("2099-12-13T19:00:00Z");

function lot(over: Partial<Lot> = {}): Lot {
  return {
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
    startTime: start,
    endTime: end,
    marketingDetails: {},
    ...over,
  } as unknown as Lot;
}
const atgOpen = lot({ atgSaleState: "live", atgClosed: false });
const atgSold = lot({
  status: "ended",
  atgSaleState: "ended",
  atgClosed: true,
  atgSold: true,
  atgHammerPrice: "9200.00",
});

describe("a lot run on ATG, on every card surface", () => {
  it("is flagged external by the shared badge props, and a LAX lot is not", () => {
    expect(lotStatusBadgeProps(atgOpen)).toMatchObject({ external: true });
    expect(lotStatusBadgeProps(lot())).not.toHaveProperty("external");
  });

  it("renders no status badge and no clock", () => {
    const { container } = render(
      <>
        <LotStatusBadge {...lotStatusBadgeProps(atgOpen)} />
        <LotStatusTimer {...lotStatusBadgeProps(atgOpen)} />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("still renders both for a lot LAX runs", () => {
    const { container } = render(
      <>
        <LotStatusBadge {...lotStatusBadgeProps(lot())} />
        <LotStatusTimer {...lotStatusBadgeProps(lot())} />
      </>,
    );
    expect(container).not.toBeEmptyDOMElement();
  });

  it("home cards say where to bid and carry the ATG flag, never the LAX price", () => {
    const card = toLotCardVM(atgOpen);
    expect(card).toMatchObject({
      atgSaleState: "live",
      priceLabel: "Bidding",
      priceFormatted: "On LAX Auctions",
    });
    expect(JSON.stringify(card)).not.toContain("777");
    expect(toLotCardVM(atgSold)).toMatchObject({
      priceLabel: "Sold",
      priceFormatted: "£9,200 hammer",
    });
    expect(toLotCardVM(lot())).not.toHaveProperty("atgSaleState");
  });

  it("the home hero is flagged external so it shows no LAX bid, bids or clock", () => {
    expect(toHeroLotVM(atgOpen, "Sale")).toMatchObject({
      external: true,
      isAuctionLive: false,
      priceLabel: "Bidding",
    });
    expect(toHeroLotVM(lot(), "Sale")).not.toHaveProperty("external");
  });

  it("artist, search and department rows get the shared line", () => {
    expect(lotPriceDisplay(atgOpen)).toEqual({ label: "Bidding", value: "On LAX Auctions" });
    expect(lotRowPriceText(atgOpen, "£777.00")).toBe("Bidding On LAX Auctions");
    expect(lotRowPriceText(atgSold, "£777.00")).toBe("Sold £9,200 hammer");
    expect(lotRowPriceText(lot(), "£777.00")).toBe("£777.00");
  });

  it("the rail of a lot page carries the ATG line, not the LAX bid", () => {
    const rail = mapSiblingsToRailVM(
      lot({ id: "other" }),
      { id: "s1", title: "Sale" },
      [atgOpen],
      [],
      () => "Seller",
    );
    expect(rail.cards[0]?.atgLine).toEqual({ label: "Bidding", value: "On LAX Auctions" });
    const quickLook = lotQuickLookFromRailCard(rail.cards[0] as never);
    expect(quickLook).toMatchObject({
      external: true,
      currentBidLabel: "Bidding",
      currentBidValue: "On LAX Auctions",
    });
  });

  it("quick look has no clock, minimum bid or premium, and ignores the LAX record on enrichment", () => {
    const vm = lotQuickLookFromLot(atgOpen as never);
    expect(vm).toMatchObject({ external: true, currentBidValue: "On LAX Auctions" });
    const enrichment = lotQuickLookEnrichmentFromLot(atgOpen);
    expect(enrichment).not.toHaveProperty("minNextBidValue");
    expect(enrichment).not.toHaveProperty("buyersPremiumHint");
    expect(enrichment).not.toHaveProperty("currentBidValue");
    expect(enrichment).not.toHaveProperty("endTime");
    const merged = mergeLotQuickLookEnrichment(vm, {
      status: "active",
      currentBidLabel: "Current bid",
      currentBidValue: "£777.00",
      minNextBidValue: "£800.00",
    });
    expect(merged.currentBidValue).toBe("On LAX Auctions");
    expect(merged).not.toHaveProperty("minNextBidValue");
  });

  it("quick look from a home card keeps the line and the external flag", () => {
    const vm = lotQuickLookFromLotCardVM(toLotCardVM(atgOpen));
    expect(vm.estimateValue).toBe("On LAX Auctions");
    expect(vm.external).toBe(true);
  });
});
