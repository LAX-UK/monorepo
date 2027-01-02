import { describe, expect, it } from "vitest";
import {
  atgLotNeutralState,
  atgLotPageState,
  atgLotPageWatchable,
  atgSchemaOffer,
} from "./atg-lot-page";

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

  it("reads an untagged or open lot as Closed, not Live, once ATG has ended every lot", () => {
    const finished = sale({ atgBiddingClosed: true });
    for (const tagged of [[], [{ id: "l1", atgSaleState: "live", atgClosed: false } as const]]) {
      const state = atgLotPageState(auction, finished, tagged, null, after);
      expect(state?.phase).toBe("finished");
      expect(state?.result).toEqual({ kind: "closed" });
      expect(state?.badge.label).toBe("Closed");
    }
  });

  it("reads a lot still open when the auction was closed as Closed, not Not sold", () => {
    const state = atgLotPageState(
      auction,
      sale({ atgAuctionState: "ended" }),
      [{ id: "l1", atgSaleState: "ended", atgClosed: true }],
      null,
      after,
    );
    expect(state?.result).toEqual({ kind: "closed" });
    expect(state?.badge.label).toBe("Closed");
  });

  it("is open while the sale runs and the lot has no tags", () => {
    expect(atgLotPageState(auction, sale(), null, null, during)?.result).toEqual({ kind: "open" });
  });
});

describe("watching an ATG lot from its page", () => {
  const closingTime = new Date("2026-12-13T19:05:00Z");
  it.each([
    ["before", {}, new Date("2026-11-28T12:00:00Z"), true],
    ["live", {}, during, true],
    ["closing", {}, closingTime, true],
    ["finished", { atgBiddingClosed: true }, after, false],
    ["ended", { atgAuctionState: "ended" }, after, false],
  ] as const)("phase %s", (phase, over, now, watchable) => {
    const state = atgLotPageState(auction, sale(over), null, null, now);
    expect(state?.phase).toBe(phase);
    expect(state && atgLotPageWatchable(state)).toBe(watchable);
  });
});

describe("lot naming for a private enquiry", () => {
  const named = { ...(auction as object), title: "Blue Horizon", lotNumber: 12 } as never;

  it("hands the lot's title and number to the panel, with or without its sale", () => {
    expect(atgLotPageState(named, sale(), null, null, during)?.lot).toMatchObject({
      title: "Blue Horizon",
      lotNumber: 12,
    });
    expect(atgLotNeutralState(named, null, during).lot).toMatchObject({
      title: "Blue Horizon",
      lotNumber: 12,
    });
  });

  it("leaves them out when the lot gave none", () => {
    const lot = atgLotPageState(auction, sale(), null, null, during)?.lot;
    expect(lot).not.toHaveProperty("title");
    expect(lot).not.toHaveProperty("lotNumber");
  });
});

describe("atgSchemaOffer", () => {
  it("is pre-order before opening and in stock while open", () => {
    expect(atgSchemaOffer("before", { kind: "open" })).toEqual({
      availability: "https://schema.org/PreOrder",
    });
    expect(atgSchemaOffer("live", { kind: "open" })).toEqual({
      availability: "https://schema.org/InStock",
    });
    expect(atgSchemaOffer("closing", { kind: "open" })).toEqual({
      availability: "https://schema.org/InStock",
    });
  });

  it("is no offer once the lot has closed, sold or not, or awaiting its result", () => {
    expect(atgSchemaOffer("finished", { kind: "closed" })).toBeNull();
    expect(atgSchemaOffer("ended", { kind: "sold", hammerPrice: "9200.00" })).toBeNull();
    expect(atgSchemaOffer("ended", { kind: "not_sold" })).toBeNull();
  });
});

const NOW = new Date("2026-12-13T20:00:00Z");

describe("atgLotNeutralState", () => {
  const bare = { id: "l1", startingPrice: "4500.00", endTime: new Date("2026-12-13T19:00:00Z") };

  it("says only where the lot is bid on while it is open", () => {
    const state = atgLotNeutralState(
      { ...bare, atgSaleState: "live", atgClosed: false },
      "£4,500 – £6,500",
      NOW,
    );
    expect(state.phase).toBeNull();
    expect(state.result).toEqual({ kind: "open" });
    expect(state.badge).toMatchObject({ label: "On ATG", tone: "neutral", dot: false });
  });

  it("offers no Watch: without the sale there is no phase to say the lot is still open", () => {
    const state = atgLotNeutralState(
      { ...bare, atgSaleState: "live", atgClosed: false },
      null,
      NOW,
    );
    expect(state.result).toEqual({ kind: "open" });
    expect(atgLotPageWatchable(state)).toBe(false);
  });

  it("keeps the lot's result when it has one, and Closed when it has none", () => {
    expect(
      atgLotNeutralState({ ...bare, atgSaleState: "ended", atgSold: false }, null, NOW).badge.label,
    ).toBe("Not sold");
    expect(atgLotNeutralState({ ...bare, atgSaleState: "ended" }, null, NOW).result).toEqual({
      kind: "closed",
    });
  });
});
