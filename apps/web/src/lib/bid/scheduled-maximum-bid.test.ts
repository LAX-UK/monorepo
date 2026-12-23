import type { ScheduledMaximumWithLot } from "@/lib/data/dto/dashboard-dtos";
import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import { groupMyBids, myBidStatus } from "./my-bid-status";
import { buildMyBidsVm } from "./my-bids.vm";
import { isScheduledMaximumBid, scheduledMaximumAsBidRow } from "./scheduled-maximum-bid";

const NOW = new Date("2026-11-25T12:00:00.000Z");

function lot(overrides: Partial<Lot> = {}): Lot {
  return {
    id: "lot-7",
    saleId: "sale-1",
    lotNumber: 7,
    title: "Harbour at dusk",
    description: null,
    medium: "Oil on canvas",
    dimensions: "61 × 50 cm",
    images: ["/img/harbour.jpg"],
    categoryId: "",
    auctionType: "english",
    startingPrice: "1000",
    reservePrice: null,
    buyNowPrice: null,
    currentPrice: "1000",
    buyerPremiumRate: "0.25",
    minBidIncrement: "100",
    dutchDecrementAmount: null,
    dutchDecrementIntervalMs: 60_000,
    dutchLastDecrementAt: null,
    startTime: new Date("2026-11-27T10:00:00.000Z"),
    endTime: new Date("2026-11-27T18:00:00.000Z"),
    status: "scheduled",
    winnerId: null,
    marketingDetails: {},
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function waiting(overrides: Partial<Lot> = {}): ScheduledMaximumWithLot {
  return {
    maximum: {
      id: "max-1",
      lotId: "lot-7",
      userId: "user-1",
      buyerLegalEntityId: "acct-1",
      maxAmount: "9000.00",
      placedAt: new Date("2026-11-25T09:00:00.000Z"),
    },
    lot: lot(overrides),
  };
}

describe("a maximum left before the lot opens", () => {
  it("becomes a row that is marked as not yet bid", () => {
    const row = scheduledMaximumAsBidRow(waiting());
    expect(isScheduledMaximumBid(row.bid)).toBe(true);
    expect(row.bid).toMatchObject({ amount: "9000.00", maxAutoBidAmount: "9000.00" });
    expect(row.bid.isWinning).toBe(false);
  });

  it("stays 'maximum set' while the lot waits, and while the saleroom is still bidding it", () => {
    for (const status of ["draft", "scheduled", "active"] as const) {
      expect(myBidStatus(scheduledMaximumAsBidRow(waiting({ status })), "user-1")).toBe(
        "maximum-set",
      );
    }
  });

  it("is not a standing once the lot has ended without the maximum being bid", () => {
    expect(myBidStatus(scheduledMaximumAsBidRow(waiting({ status: "ended" })), "user-1")).toBe(
      "not-won",
    );
  });

  it("lands in Active", () => {
    const [entry] = groupMyBids([scheduledMaximumAsBidRow(waiting())], "user-1").active;
    expect(entry?.status).toBe("maximum-set");
  });

  it("offers View lot, where a new maximum replaces this one", () => {
    const vm = buildMyBidsVm({
      rows: [scheduledMaximumAsBidRow(waiting())],
      userId: "user-1",
      now: NOW,
    });
    const [card] = vm.cardsByTab.active;
    expect(card?.next).toMatchObject({ kind: "view-lot", label: "View lot" });
    expect(card?.more).toEqual([]);
  });

  it("shows the maximum, the lot, the sale and the opening time on its card", () => {
    const vm = buildMyBidsVm({
      rows: [scheduledMaximumAsBidRow(waiting())],
      userId: "user-1",
      saleTitleById: { "sale-1": "Autumn Sale" },
      now: NOW,
    });
    const [card] = vm.cardsByTab.active;
    expect(card).toMatchObject({
      statusLabel: "Maximum set",
      lotLabel: "Lot 7",
      saleTitle: "Autumn Sale",
      placementNote: null,
    });
    expect(card?.figures.map((f) => [f.label, f.value])).toEqual([
      ["current bid", "–"],
      ["your maximum", "£9,000.00"],
      ["opens", "27 Nov 10:00"],
    ]);
    expect(vm.cardsByTab.won).toEqual([]);
    expect(vm.liveLots).toEqual([]);
  });
});
