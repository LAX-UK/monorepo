import type { Lot, Sale } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  atgCatalogState,
  atgDisplayListLot,
  atgDisplayLot,
  atgDisplaySale,
  atgLotBadge,
  atgPublicSale,
  atgSalePhase,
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
      tone: "upcoming",
      pulse: false,
    });
    expect(atgLotBadge("live", open, opens, at)).toMatchObject({
      label: "Live on LAX Auctions",
      tone: "muted",
      pulse: false,
    });
    expect(atgLotBadge("closing", open, opens, at)).toMatchObject({
      label: "Closing now",
      tone: "muted",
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
