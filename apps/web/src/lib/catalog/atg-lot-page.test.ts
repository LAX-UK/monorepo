import { describe, expect, it } from "vitest";
import { atgLotPageState, atgSchemaAvailability } from "./atg-lot-page";

const startTime = new Date("2026-11-29T18:00:00Z");
const endTime = new Date("2026-12-13T19:00:00Z");
const sale = (over = {}) =>
  ({
    status: "draft",
    sellingPlatform: "atg",
    atgDistribution: "public_marketplace",
    atgAuctionState: "live",
    startTime,
    endTime,
    ...over,
  }) as never;
const auction = { id: "l1", startingPrice: "4500.00", endTime } as never;
const during = new Date("2026-12-01T12:00:00Z");
const after = new Date("2026-12-13T19:30:00Z");

describe("atgLotPageState", () => {
  it("is null for a lot LAX runs itself", () => {
    expect(
      atgLotPageState(auction, sale({ sellingPlatform: "free" }), null, null, during),
    ).toBeNull();
  });

  it("works the result out once and hands it to the pill and the panel", () => {
    const state = atgLotPageState(
      auction,
      sale({ atgAuctionState: "ended" }),
      [
        {
          id: "l1",
          atgSaleState: "ended",
          atgClosed: true,
          atgSold: true,
          atgHammerPrice: "9200.00",
        },
      ],
      "£4,500–£6,500",
      after,
    );
    expect(state?.result).toEqual({ kind: "sold", hammerPrice: "9200.00" });
    expect(state?.lot.result).toBe(state?.result);
    expect(state?.badge.label).toBe("Sold");
    expect(state?.lot).toMatchObject({ estimateLine: "£4,500–£6,500", endTime });
  });

  it("falls back to closed, never not sold, when an ended sale's lot has no tags", () => {
    const state = atgLotPageState(auction, sale({ atgAuctionState: "ended" }), [], null, after);
    expect(state?.result).toEqual({ kind: "closed" });
    expect(state?.badge.label).toBe("Closed");
  });

  it("is open while the sale runs and the lot has no tags", () => {
    expect(atgLotPageState(auction, sale(), null, null, during)?.result).toEqual({ kind: "open" });
  });
});

describe("atgSchemaAvailability", () => {
  it("is pre-order before opening and in stock while open", () => {
    expect(atgSchemaAvailability("before", { kind: "open" })).toBe("https://schema.org/PreOrder");
    expect(atgSchemaAvailability("live", { kind: "open" })).toBe("https://schema.org/InStock");
  });

  it("says nothing while closed with no result, then sold out or discontinued", () => {
    expect(atgSchemaAvailability("finished", { kind: "closed" })).toBeNull();
    expect(atgSchemaAvailability("ended", { kind: "sold", hammerPrice: null })).toBe(
      "https://schema.org/SoldOut",
    );
    expect(atgSchemaAvailability("ended", { kind: "not_sold" })).toBe(
      "https://schema.org/Discontinued",
    );
  });
});
