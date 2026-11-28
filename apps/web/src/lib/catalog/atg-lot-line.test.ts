import { describe, expect, it } from "vitest";
import { atgLotLine } from "./atg-lot-line";

describe("atgLotLine", () => {
  it("is null for a lot LAX runs itself, so its own price shows", () => {
    expect(atgLotLine({})).toBeNull();
  });

  it("says where to bid while the lot is open, and Closed once ATG has ended it", () => {
    expect(atgLotLine({ atgSaleState: "live", atgClosed: false })).toEqual({
      label: "Bidding",
      value: "On LAX Auctions",
    });
    expect(atgLotLine({ atgSaleState: "live", atgClosed: true })).toEqual({
      label: "Bidding",
      value: "Closed",
    });
  });

  it("says when it opens, never Bidding, until the sale's start", () => {
    const lot = {
      atgSaleState: "live",
      atgClosed: false,
      startTime: new Date("2026-11-29T18:00:00Z"),
    } as const;
    expect(atgLotLine(lot, new Date("2026-11-28T12:00:00Z"))).toEqual({
      label: "On LAX Auctions",
      value: "Opens Sun 29 Nov",
    });
    expect(atgLotLine(lot, new Date("2026-11-29T18:00:00Z"))).toEqual({
      label: "Bidding",
      value: "On LAX Auctions",
    });
  });

  it("shows the hammer of a sold lot, labelled hammer", () => {
    expect(atgLotLine({ atgSaleState: "ended", atgSold: true, atgHammerPrice: "9200.00" })).toEqual(
      { label: "Sold", value: "£9,200 hammer" },
    );
  });

  it("says Sold with no price when ATG gave no hammer, and Not sold with none ever", () => {
    expect(atgLotLine({ atgSaleState: "ended", atgSold: true })).toEqual({
      label: "Result",
      value: "Sold",
    });
    expect(atgLotLine({ atgSaleState: "ended", atgSold: false })).toEqual({
      label: "Result",
      value: "Not sold",
    });
  });
});
