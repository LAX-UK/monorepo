import type { Lot, Sale } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  atgCatalogState,
  atgDisplayListLot,
  atgDisplayLot,
  atgDisplaySale,
  atgHeroFacts,
  atgLotBadge,
  atgPublicSale,
  atgSalePhase,
  atgSalePill,
  isAtgReadOnlyCatalogSale,
} from "./atg-catalog-display";

const now = new Date("2026-10-14T12:00:00Z");
const past = new Date("2026-10-13T12:00:00Z");
const future = new Date("2026-10-15T12:00:00Z");

const later = new Date("2026-10-16T12:00:00Z");

const sale = (over: Partial<Sale>) =>
  ({
    status: "draft",
    sellingPlatform: "atg",
    atgDistribution: "public_marketplace",
    startTime: past,
    endTime: later,
    ...over,
  }) as Sale;
const lot = (over: Partial<Lot>) =>
  ({ id: "l1", status: "draft", startTime: past, ...over }) as Lot;

describe("atgCatalogState", () => {
  it("is null unless the draft sale is ATG-owned", () => {
    expect(atgCatalogState(null)).toBeNull();
    expect(atgCatalogState(sale({ sellingPlatform: "free" }))).toBeNull();
    expect(atgCatalogState(sale({ status: "active" }))).toBeNull();
    expect(atgCatalogState(sale({ atgDistribution: "private_test" }))).toBeNull();
    expect(atgCatalogState(sale({ atgAuctionState: "live" }))).toBe("live");
    expect(atgCatalogState(sale({ atgAuctionState: "ended" }))).toBe("ended");
  });
});

describe("atgDisplaySale", () => {
  it("reads a live ATG sale as scheduled before its start and active after", () => {
    expect(atgDisplaySale(sale({ startTime: future }), now).status).toBe("scheduled");
    expect(atgDisplaySale(sale({}), now).status).toBe("active");
  });

  it("reads an ended ATG sale as ended and leaves other sales untouched", () => {
    expect(atgDisplaySale(sale({ atgAuctionState: "ended" }), now).status).toBe("ended");
    const free = sale({ sellingPlatform: "free" });
    expect(atgDisplaySale(free, now)).toBe(free);
  });
});

describe("atgDisplayLot", () => {
  it("tags draft lots with the sale's state and reads them as live, closed or by result", () => {
    expect(atgDisplayLot(lot({}), sale({}), now)).toMatchObject({
      status: "active",
      atgSaleState: "live",
    });
    expect(atgDisplayLot(lot({ startTime: future }), sale({}), now).status).toBe("scheduled");
    expect(
      atgDisplayLot(lot({ atgSaleState: "live", atgClosed: true }), sale({}), now),
    ).toMatchObject({
      status: "ended",
      hasWinner: false,
    });
    const ended = sale({ atgAuctionState: "ended" });
    expect(atgDisplayLot(lot({ atgSold: true }), ended, now)).toMatchObject({
      status: "ended",
      hasWinner: true,
      winnerId: null,
      atgSaleState: "ended",
    });
    expect(atgDisplayLot(lot({}), ended, now)).toMatchObject({ status: "ended", hasWinner: false });
  });

  it("leaves non-draft lots and lots of non-ATG sales untouched", () => {
    const cancelled = lot({ status: "cancelled" });
    expect(atgDisplayLot(cancelled, sale({}), now)).toBe(cancelled);
    const draft = lot({});
    expect(atgDisplayLot(draft, sale({ sellingPlatform: "lax" }), now)).toBe(draft);
  });
});

describe("atgDisplayListLot", () => {
  it("uses the API's atgSaleState tag", () => {
    expect(atgDisplayListLot(lot({ atgSaleState: "live" }), now).status).toBe("active");
    expect(atgDisplayListLot(lot({ atgSaleState: "live", atgClosed: true }), now)).toMatchObject({
      status: "ended",
      hasWinner: false,
    });
    expect(atgDisplayListLot(lot({ atgSaleState: "ended", atgSold: true }), now)).toMatchObject({
      status: "ended",
      hasWinner: true,
    });
    const plain = lot({});
    expect(atgDisplayListLot(plain, now)).toBe(plain);
  });
});

describe("atgSalePhase", () => {
  const closingNow = new Date("2026-10-16T12:30:00Z");

  it("is before the start and live after it", () => {
    expect(atgSalePhase(sale({ startTime: future }), now)).toBe("before");
    expect(atgSalePhase(sale({}), now)).toBe("live");
  });

  it("is closing from the sale's end time while ATG still has lots open", () => {
    expect(atgSalePhase(sale({}), closingNow)).toBe("closing");
    expect(atgSalePhase(sale({ atgBiddingClosed: false }), closingNow)).toBe("closing");
  });

  it("is finished once ATG reports every lot ended, even before staff close it", () => {
    expect(atgSalePhase(sale({ atgBiddingClosed: true }), closingNow)).toBe("finished");
    expect(atgSalePhase(sale({ atgBiddingClosed: true }), now)).toBe("finished");
  });

  it("is ended once staff close the auction, whatever ATG reported", () => {
    expect(atgSalePhase(sale({ atgAuctionState: "ended" }), now)).toBe("ended");
    expect(
      atgSalePhase(sale({ atgAuctionState: "ended", atgBiddingClosed: true }), closingNow),
    ).toBe("ended");
  });

  it("is before the opening even if lots read as ended (a sale cannot finish before it starts)", () => {
    expect(atgSalePhase(sale({ startTime: future, atgBiddingClosed: true }), now)).toBe("before");
  });

  it("is null for sales that are not ATG-owned", () => {
    expect(atgSalePhase(null, now)).toBeNull();
    expect(atgSalePhase(sale({ sellingPlatform: "free" }), now)).toBeNull();
  });
});

describe("atgLotBadge", () => {
  const opens = new Date("2026-11-29T18:00:00Z");
  const at = new Date("2026-11-27T12:00:00Z");
  const open = { kind: "open" } as const;

  it("says when it opens, that it is live or closing, or that it has closed", () => {
    expect(atgLotBadge("before", open, opens, at)).toMatchObject({
      label: "Opens Sun 29 Nov",
      tone: "info",
      dot: false,
    });
    expect(atgLotBadge("live", open, opens, at)).toMatchObject({
      label: "Live on LAX Auctions",
      dot: true,
    });
    expect(atgLotBadge("closing", open, opens, at)).toMatchObject({
      label: "Closing now",
      tone: "neutral",
      dot: true,
    });
    expect(atgLotBadge("live", { kind: "closed" }, opens, at).label).toBe("Closed");
    expect(atgLotBadge("finished", open, opens, at).label).toBe("Closed");
  });

  it("says the result once the auction is closed", () => {
    expect(atgLotBadge("ended", { kind: "sold", hammerPrice: "9200.00" }, opens, at).label).toBe(
      "Sold",
    );
    expect(atgLotBadge("ended", { kind: "not_sold" }, opens, at).label).toBe("Not sold");
  });
});

describe("isAtgReadOnlyCatalogSale", () => {
  it("is true for an ATG-owned public sale in any phase, false otherwise", () => {
    expect(isAtgReadOnlyCatalogSale(sale({}))).toBe(true);
    expect(isAtgReadOnlyCatalogSale(sale({ atgAuctionState: "ended" }))).toBe(true);
    expect(isAtgReadOnlyCatalogSale(sale({ sellingPlatform: "free" }))).toBe(false);
    expect(isAtgReadOnlyCatalogSale(sale({ atgDistribution: "private_test" }))).toBe(false);
    expect(isAtgReadOnlyCatalogSale(null)).toBe(false);
  });
});

describe("atgSalePill", () => {
  const afterEnd = new Date("2026-10-16T12:30:00Z");

  it("says Closing now, with the live dot, once lots are closing", () => {
    expect(atgSalePill(sale({}), afterEnd)).toEqual({ label: "Closing now", dot: true });
  });

  it("says Bidding closed, with no dot, once ATG reports every lot ended", () => {
    expect(atgSalePill(sale({ atgBiddingClosed: true }), afterEnd)).toEqual({
      label: "Bidding closed",
      dot: false,
    });
  });

  it("says Live, neutral with the dot, while lots are open", () => {
    expect(atgSalePill(sale({}), now)).toEqual({ label: "Live on LAX Auctions", dot: true });
  });

  it("is null before the opening and after the close: the sale's own status reads right", () => {
    expect(atgSalePill(sale({ startTime: future }), now)).toBeNull();
    expect(atgSalePill(sale({ atgAuctionState: "ended" }), afterEnd)).toBeNull();
    expect(atgSalePill(sale({ sellingPlatform: "free" }), afterEnd)).toBeNull();
  });
});

describe("atgHeroFacts", () => {
  it("keeps the count of lots sent to ATG for a sale run on ATG, in every phase", () => {
    expect(atgHeroFacts(sale({ atgLotCount: 151 }))).toEqual({ lotsLabel: "· 151 lots" });
    expect(atgHeroFacts(sale({ atgLotCount: 1, startTime: future }))).toEqual({
      lotsLabel: "· 1 lot",
    });
    expect(atgHeroFacts(sale({ atgLotCount: 151, atgAuctionState: "ended" }))).toEqual({
      lotsLabel: "· 151 lots",
    });
  });

  it("has no count when none were sent, and is null for a sale LAX runs", () => {
    expect(atgHeroFacts(sale({}))).toEqual({ lotsLabel: null });
    expect(atgHeroFacts(sale({ sellingPlatform: "free" }))).toBeNull();
    expect(atgHeroFacts(null)).toBeNull();
  });
});

describe("atgPublicSale", () => {
  it("makes a sale run on ATG an online sale, whatever format the LAX record carries", () => {
    for (const deliveryMode of ["onsite", "hybrid", "online"] as const) {
      expect(atgPublicSale({ sellingPlatform: "atg", deliveryMode }).deliveryMode).toBe("online");
    }
  });

  it("leaves a sale LAX runs, and a free sale, exactly as it is", () => {
    const lax = { sellingPlatform: "lax", deliveryMode: "onsite" } as const;
    const free = { deliveryMode: "hybrid" } as const;
    expect(atgPublicSale(lax)).toBe(lax);
    expect(atgPublicSale(free)).toBe(free);
  });
});
