import { atgLotOffer, atgLotPageState } from "@/lib/catalog/atg-lot-page";
import type { Sale } from "@auction/types";
import { describe, expect, it } from "vitest";

const sale = {
  status: "draft",
  sellingPlatform: "atg",
  atgAuctionState: "live",
  atgDistribution: "public_marketplace",
  startTime: new Date("2026-11-29T18:00:00Z"),
  endTime: new Date("2026-12-13T19:00:00Z"),
} as Sale;
const auction = { id: "l1", startingPrice: "4000.00" };
const during = new Date("2026-12-01T12:00:00Z");

describe("atgLotOffer", () => {
  const open = { kind: "open" } as const;

  it("offers the starting price before the result: pre-order, then in stock", () => {
    expect(atgLotOffer("before", open, "4000.00")).toEqual({
      availability: "https://schema.org/PreOrder",
      price: "4000.00",
    });
    expect(atgLotOffer("live", open, "4000.00").availability).toBe("https://schema.org/InStock");
    expect(atgLotOffer("closing", open, "4000.00").availability).toBe("https://schema.org/InStock");
  });

  it("is out of stock, still with the starting price, once bidding has closed without a result", () => {
    expect(atgLotOffer("closing", { kind: "closed" }, "4000.00")).toEqual({
      availability: "https://schema.org/OutOfStock",
      price: "4000.00",
    });
    expect(atgLotOffer("finished", open, "4000.00").availability).toBe(
      "https://schema.org/OutOfStock",
    );
  });

  it("gives the outcome and no price after the auction is closed", () => {
    expect(atgLotOffer("ended", { kind: "sold", hammerPrice: "9200.00" }, "4000.00")).toEqual({
      availability: "https://schema.org/SoldOut",
      price: null,
    });
    expect(atgLotOffer("ended", { kind: "not_sold" }, "4000.00")).toEqual({
      availability: "https://schema.org/OutOfStock",
      price: null,
    });
  });
});

describe("atgLotPageState", () => {
  it("is null when LAX runs the lot", () => {
    expect(atgLotPageState(auction, { ...sale, sellingPlatform: "lax" }, null, null, during)).toBe(
      null,
    );
  });

  it("reads an open lot from the sale's tagged lots", () => {
    const state = atgLotPageState(
      auction,
      sale,
      [{ id: "l1", atgSaleState: "live", atgClosed: false }],
      "£6,000 – £8,000",
      during,
    );
    expect(state?.badge).toMatchObject({ label: "Live on LAX Auctions", tone: "live" });
    expect(state?.lot.estimateLine).toBe("£6,000 – £8,000");
    expect(state?.offer.availability).toBe("https://schema.org/InStock");
  });

  it("says closed for a lot ATG has ended before the auction is closed", () => {
    const state = atgLotPageState(
      auction,
      sale,
      [{ id: "l1", atgSaleState: "live", atgClosed: true }],
      null,
      during,
    );
    expect(state?.badge.label).toBe("Closed");
  });

  it("says closed, never not sold, when an ended sale's lot has no tags", () => {
    const ended = { ...sale, atgAuctionState: "ended" as const };
    const state = atgLotPageState(auction, ended, null, null, new Date("2026-12-14T09:00:00Z"));
    expect(state?.badge.label).toBe("Closed");
    expect(state?.offer.price).toBe("4000.00");
  });
});
