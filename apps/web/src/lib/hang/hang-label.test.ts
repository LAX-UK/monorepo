import { describe, expect, it } from "vitest";
import { hangLot, hangSale } from "./hang-fixtures";
import { hangLabelModel, soldPriceWithPremium } from "./hang-label";
import { formatHangMoney } from "./hang-money";

const NOW = new Date("2026-11-01T12:00:00.000Z");
const ctx = { sale: hangSale(), timeZone: hangSale().timeZone, now: NOW };

describe("formatHangMoney", () => {
  it("drops pennies that are not there, and keeps those that are", () => {
    expect(formatHangMoney("4200.00", "GBP")).toBe("£4,200");
    expect(formatHangMoney("4200.50", "GBP")).toBe("£4,200.50");
  });
});

describe("soldPriceWithPremium", () => {
  it("adds the lot's flat buyer's premium to the hammer", () => {
    expect(soldPriceWithPremium({ currentPrice: "6200.00", buyerPremiumRate: "0.25" }, null)).toBe(
      "7750.00",
    );
  });

  it("uses the lot's own premium in preference to the sale's bands", () => {
    const sale = {
      buyerPremiumRate: "0.25",
      buyerPremiumTiers: [
        { hammerThresholdMinor: 0, rate: "0.15" },
        { hammerThresholdMinor: 50_000_000, rate: "0.10" },
      ],
    };
    expect(soldPriceWithPremium({ currentPrice: "1000.00", buyerPremiumRate: "0.25" }, sale)).toBe(
      "1250.00",
    );
  });

  it("charges the sale's bands slice by slice for a lot without its own premium", () => {
    const sale = {
      buyerPremiumRate: "0.25",
      buyerPremiumTiers: [
        { hammerThresholdMinor: 0, rate: "0.15" },
        { hammerThresholdMinor: 50_000_000, rate: "0.10" },
      ],
    };
    expect(soldPriceWithPremium({ currentPrice: "600000.00", buyerPremiumRate: null }, sale)).toBe(
      "685000.00",
    );
  });

  it("reads the server's total when the lot carries one", () => {
    expect(
      soldPriceWithPremium(
        {
          currentPrice: "600000.00",
          buyerPremiumRate: null,
          checkoutPricing: {
            hammerMajor: "600000.00",
            premiumMajor: "85000.00",
            totalMajor: "685000.00",
            policyId: "bands:[0:0.1500,50000000:0.1000]",
            kind: "tiered",
          },
        },
        null,
      ),
    ).toBe("685000.00");
  });
});

describe("hangLabelModel", () => {
  it("leads a live lot with its current bid and when it closes, and marks it live", () => {
    const model = hangLabelModel(hangLot({ currentPrice: "4200.00" }), ctx);
    expect(model).toMatchObject({
      eyebrow: "Lot 1",
      title: "Harbour at First Light",
      price: { qualifier: "Current bid", value: "£4,200" },
      notes: ["Closes in 2 days 9 hours"],
      live: { lotId: "lot-1", currency: "GBP" },
    });
  });

  it("tells the date for a live lot closing beyond a week", () => {
    const model = hangLabelModel(hangLot({ endTime: new Date("2026-11-20T21:00:00.000Z") }), ctx);
    expect(model.notes).toEqual(["Closes Fri 20 Nov, 21:00 GMT"]);
  });

  it("writes when an upcoming lot opens in the same style and the sale's zone as a close", () => {
    const sale = { ...hangSale(), timeZone: "America/New_York" };
    const lot = hangLot({
      status: "scheduled",
      startTime: new Date("2026-11-20T21:00:00.000Z"),
      endTime: new Date("2026-11-21T21:00:00.000Z"),
    });
    const opens = hangLabelModel(lot, { sale, timeZone: sale.timeZone, now: NOW }).notes[0];
    expect(opens).toBe("Opens Fri 20 Nov, 16:00 EST");
  });

  it("tells the date in the sale's own time zone", () => {
    const sale = { ...hangSale(), timeZone: "America/New_York" };
    const model = hangLabelModel(hangLot({ endTime: new Date("2026-11-20T21:00:00.000Z") }), {
      sale,
      timeZone: sale.timeZone,
      now: NOW,
    });
    expect(model.notes).toEqual(["Closes Fri 20 Nov, 16:00 EST"]);
  });

  it("counts a lot in its final hour to the minute: a label does not tick", () => {
    const model = hangLabelModel(hangLot({ endTime: new Date("2026-11-01T12:42:08.000Z") }), ctx);
    expect(model.notes).toEqual(["Closes in 42 minutes"]);
    expect(model.notes[0]).not.toMatch(/second/);
  });

  it("tells no date for a live lot whose planned close has passed, never Closes now", () => {
    const model = hangLabelModel(hangLot({ endTime: new Date("2026-10-31T10:00:00.000Z") }), ctx);
    expect(model.notes).toEqual([]);
    expect(model.live).toBeDefined();
  });

  it("says Starting bid until a bid is placed", () => {
    expect(hangLabelModel(hangLot(), ctx).price).toEqual({
      qualifier: "Starting bid",
      value: "£1,000",
    });
  });

  it("leads an upcoming lot with its estimate, else its opening bid, and does not follow bids", () => {
    const upcoming = hangLot({ status: "scheduled" });
    const withEstimate = hangLabelModel(
      {
        ...upcoming,
        marketingDetails: { estimate: { low: "800", high: "1200", currency: "GBP" } },
      },
      ctx,
    );
    expect(withEstimate.price?.qualifier).toBe("Estimate");
    expect(withEstimate.live).toBeUndefined();
    expect(hangLabelModel(upcoming, ctx).price).toEqual({
      qualifier: "Starting bid",
      value: "£1,000",
    });
    expect(hangLabelModel(upcoming, ctx).notes[0]).toMatch(/^Opens /);
  });

  it("shows a sold lot at what the buyer paid, premium included", () => {
    const sold = hangLot({
      status: "ended",
      winnerId: "u1",
      currentPrice: "6200.00",
    });
    const model = hangLabelModel(sold, ctx);
    expect(model.price).toEqual({ qualifier: "Sold for", value: "£7,750" });
    expect(model.live).toBeUndefined();
  });

  it("reads Not sold for a lot that found no buyer", () => {
    const model = hangLabelModel(
      hangLot({ status: "ended", winnerId: null, hasWinner: false }),
      ctx,
    );
    expect(model.price).toEqual({ value: "Not sold" });
  });

  it("adds Shown framed when the photograph shows a frame we have no size for", () => {
    expect(hangLabelModel(hangLot(), { ...ctx, shownFramed: true }).notes).toContain(
      "Shown framed",
    );
  });

  it("falls back to a short code when the lot has no number", () => {
    expect(hangLabelModel(hangLot({ lotNumber: null, id: "abcd-ef01-2345" }), ctx).eyebrow).toBe(
      "Lot ABCDEF",
    );
  });
});
