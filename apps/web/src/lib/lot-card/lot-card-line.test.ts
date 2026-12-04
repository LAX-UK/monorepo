import { describe, expect, it } from "vitest";
import { type LotCardLineSource, lotCardLineModel } from "./lot-card-line";

const NOW = new Date("2026-11-02T12:00:00Z");

function lot(over: Partial<LotCardLineSource> = {}): LotCardLineSource {
  return {
    id: "l1",
    status: "active",
    winnerId: null,
    currentPrice: "4200.00",
    startingPrice: "1000.00",
    auctionType: "english",
    buyNowPrice: null,
    marketingDetails: {},
    buyerPremiumRate: "0.25",
    startTime: "2026-11-01T09:00:00Z",
    endTime: "2026-11-04T21:00:00Z",
    ...over,
  };
}

describe("lotCardLineModel", () => {
  it("says what the lot page says: a live lot with bids shows the current bid and a closing clock", () => {
    expect(lotCardLineModel(lot(), NOW)).toMatchObject({
      label: "Current bid",
      value: "£4,200",
      time: "closes",
      endsAt: "2026-11-04T21:00:00.000Z",
    });
  });

  it("draws a lot tagged as in-room only with no closing clock", () => {
    const model = lotCardLineModel(lot({ inRoomOnly: true }), NOW);
    expect(model.time).not.toBe("closes");
    expect(lotCardLineModel(lot(), NOW).time).toBe("closes");
  });

  it("shows the starting bid before the first bid", () => {
    expect(lotCardLineModel(lot({ currentPrice: "1000.00" }), NOW)).toMatchObject({
      label: "Starting bid",
      value: "£1,000",
    });
  });

  it("counts to the opening of a lot that has not started", () => {
    const model = lotCardLineModel(
      lot({ status: "scheduled", startTime: "2026-11-10T09:00:00Z", currentPrice: "1000.00" }),
      NOW,
    );
    expect(model).toMatchObject({ label: "Starting bid", time: "opens" });
  });

  it("reports the buyer's price of a sold lot and 'Not sold' for one that did not sell", () => {
    expect(
      lotCardLineModel(
        lot({
          status: "ended",
          winnerId: "u1",
          endTime: "2026-11-01T10:00:00Z",
          checkoutPricing: {
            hammerMajor: "4200.00",
            premiumMajor: "1050.00",
            totalMajor: "5250.00",
            policyId: "flat:0.25",
            kind: "flat",
          },
        }),
        NOW,
      ),
    ).toMatchObject({ label: "Sold for", value: "£5,250", time: "ended" });
    expect(
      lotCardLineModel(lot({ status: "ended", endTime: "2026-11-01T10:00:00Z" }), NOW),
    ).toMatchObject({ label: "Not sold", value: null });
  });

  describe("a lot the server still has open", () => {
    const hybrid = { status: "active", deliveryMode: "hybrid" } as const;
    const overrun = lot({
      endTime: "2026-11-02T10:00:00Z",
      currentPrice: "1750.00",
      startingPrice: "1750.00",
    });

    it("is never 'Not sold' when a hybrid sale runs past the lot's planned time", () => {
      const model = lotCardLineModel(overrun, NOW, { sale: hybrid });
      expect(model.label).not.toBe("Not sold");
      expect(model).toMatchObject({ label: "Starting bid", value: "£1,750", time: "closes" });
    });

    it("says the same on a device clock that is hours fast or slow", () => {
      const fast = new Date(NOW.getTime() + 6 * 3_600_000);
      const slow = new Date(NOW.getTime() - 6 * 3_600_000);
      for (const clock of [fast, slow]) {
        const model = lotCardLineModel(overrun, clock, { sale: hybrid });
        expect(model).toMatchObject({ label: "Starting bid", value: "£1,750" });
      }
      // The lot with time left on a fast clock is open too, not a result.
      const open = lotCardLineModel(lot(), new Date("2026-11-09T00:00:00Z"), { sale: hybrid });
      expect(open.label).toBe("Current bid");
    });

    it("is not 'Not sold' on an online sale either", () => {
      const online = { status: "active", deliveryMode: "online" } as const;
      expect(lotCardLineModel(overrun, NOW, { sale: online }).label).not.toBe("Not sold");
    });
  });
});
