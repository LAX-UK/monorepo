import { atgLotPageState, atgSchemaOffer } from "@/lib/catalog/atg-lot-page";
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
const auction = { id: "l1", startingPrice: "4000.00", endTime: new Date("2026-12-13T19:00:00Z") };
const during = new Date("2026-12-01T12:00:00Z");

describe("atgSchemaOffer", () => {
  it("is pre-order before opening and in stock while open", () => {
    expect(atgSchemaOffer("before", { kind: "open" })).toEqual({
      availability: "https://schema.org/PreOrder",
    });
    expect(atgSchemaOffer("live", { kind: "open" })).toEqual({
      availability: "https://schema.org/InStock",
    });
    expect(atgSchemaOffer("closing", { kind: "open" })?.availability).toBe(
      "https://schema.org/InStock",
    );
  });

  it("gives no offer once the lot is closed, sold or not sold", () => {
    expect(atgSchemaOffer("closing", { kind: "closed" })).toBeNull();
    expect(atgSchemaOffer("ended", { kind: "sold", hammerPrice: "9200.00" })).toBeNull();
    expect(atgSchemaOffer("ended", { kind: "not_sold" })).toBeNull();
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
    expect(state?.badge).toMatchObject({ label: "Live on LAX Auctions", tone: "muted" });
    expect(state?.lot.estimateLine).toBe("£6,000 – £8,000");
    expect(state?.result).toEqual({ kind: "open" });
    expect(state?.phase).toBe("live");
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
    expect(state?.result).toEqual({ kind: "closed" });
  });

  it("reads an untagged or open lot as closed once bidding has finished, never as open", () => {
    const finished = { ...sale, atgBiddingClosed: true };
    const after = new Date("2026-12-13T20:30:00Z");
    for (const lots of [null, [{ id: "l1", atgSaleState: "live" as const, atgClosed: false }]]) {
      const state = atgLotPageState(auction, finished, lots, null, after);
      expect(state?.phase).toBe("finished");
      expect(state?.result).toEqual({ kind: "closed" });
      expect(state?.badge.label).toBe("Closed");
    }
  });
});
