import { describe, expect, it } from "vitest";
import {
  RECOVER_ARTIST_PART_ABOVE_PENCE,
  adjustmentStatusForRefund,
  defaultRefundSplit,
  owesBackAfterPayout,
  purposeCountsAtSettlement,
  withoutArtistPart,
} from "./refund-split.js";

const room = { artistRoomPence: 8_000, deliveryRoomPence: 1_200, coversWholeOrder: true };

describe("defaultRefundSplit", () => {
  it("puts an item refund on the artist, up to what is left of the sale price", () => {
    expect(defaultRefundSplit({ purpose: "item", sharePence: 3_000, ...room })).toEqual({
      artistPence: 3_000,
      deliveryPence: 0,
      goodwillPence: 0,
    });
    expect(defaultRefundSplit({ purpose: "item", sharePence: 8_000, ...room })).toEqual({
      artistPence: 8_000,
      deliveryPence: 0,
      goodwillPence: 0,
    });
  });

  it("puts what an item refund has above the sale price on LAX as goodwill", () => {
    expect(
      defaultRefundSplit({ purpose: "item", sharePence: 8_500, ...room, artistRoomPence: 7_000 }),
    ).toEqual({ artistPence: 7_000, deliveryPence: 0, goodwillPence: 1_500 });
  });

  it("never puts anything on the artist when nothing of the sale price is left", () => {
    expect(
      defaultRefundSplit({ purpose: "item", sharePence: 500, ...room, artistRoomPence: 0 }),
    ).toEqual({ artistPence: 0, deliveryPence: 0, goodwillPence: 500 });
  });

  it("keeps a delivery refund entirely with LAX", () => {
    expect(defaultRefundSplit({ purpose: "delivery", sharePence: 1_200, ...room })).toEqual({
      artistPence: 0,
      deliveryPence: 1_200,
      goodwillPence: 0,
    });
  });

  it("keeps a goodwill refund entirely with LAX, however large", () => {
    expect(defaultRefundSplit({ purpose: "goodwill", sharePence: 8_000, ...room })).toEqual({
      artistPence: 0,
      deliveryPence: 0,
      goodwillPence: 8_000,
    });
  });

  it("takes each item's remaining price from the artist on a whole-order refund, then delivery, then goodwill", () => {
    expect(defaultRefundSplit({ purpose: "whole_order", sharePence: 9_200, ...room })).toEqual({
      artistPence: 8_000,
      deliveryPence: 1_200,
      goodwillPence: 0,
    });
    expect(defaultRefundSplit({ purpose: "whole_order", sharePence: 9_700, ...room })).toEqual({
      artistPence: 8_000,
      deliveryPence: 1_200,
      goodwillPence: 500,
    });
    expect(
      defaultRefundSplit({
        purpose: "whole_order",
        sharePence: 8_300,
        ...room,
        deliveryRoomPence: 0,
      }),
    ).toEqual({ artistPence: 8_000, deliveryPence: 0, goodwillPence: 300 });
  });

  it("proposes nothing for a whole-order refund smaller than what is left, a frame, or a refund with no stated purpose", () => {
    expect(
      defaultRefundSplit({
        purpose: "whole_order",
        sharePence: 4_000,
        ...room,
        coversWholeOrder: false,
      }),
    ).toBeNull();
    expect(defaultRefundSplit({ purpose: "frame", sharePence: 1_000, ...room })).toBeNull();
    expect(defaultRefundSplit({ purpose: "not_stated", sharePence: 1_000, ...room })).toBeNull();
  });

  it("always adds up to the share", () => {
    for (const purpose of ["item", "delivery", "goodwill", "whole_order"] as const) {
      for (const sharePence of [1, 999, 8_000, 12_345]) {
        for (const artistRoomPence of [0, 500, 8_000]) {
          const split = defaultRefundSplit({
            purpose,
            sharePence,
            artistRoomPence,
            deliveryRoomPence: 300,
            coversWholeOrder: true,
          });
          expect(split).not.toBeNull();
          expect(
            (split?.artistPence ?? 0) + (split?.deliveryPence ?? 0) + (split?.goodwillPence ?? 0),
          ).toBe(sharePence);
        }
      }
    }
  });

  it("only an item or a whole-order refund can put anything on the artist", () => {
    for (const purpose of ["delivery", "goodwill"] as const) {
      expect(defaultRefundSplit({ purpose, sharePence: 50_000, ...room })?.artistPence).toBe(0);
    }
  });
});

describe("withoutArtistPart", () => {
  it("moves the artist part to goodwill and keeps the total", () => {
    expect(
      withoutArtistPart({ artistPence: 3_000, deliveryPence: 200, goodwillPence: 100 }),
    ).toEqual({
      artistPence: 0,
      deliveryPence: 200,
      goodwillPence: 3_100,
    });
  });
});

describe("what counts at settlement", () => {
  it("counts an item or whole-order refund, and nothing else, towards a full refund", () => {
    expect(purposeCountsAtSettlement("item")).toBe(true);
    expect(purposeCountsAtSettlement("whole_order")).toBe(true);
    for (const purpose of ["delivery", "goodwill", "frame", "not_stated"] as const) {
      expect(purposeCountsAtSettlement(purpose)).toBe(false);
    }
  });
});

describe("recovering from a payout already paid", () => {
  it("recovers an artist part above £25.00 and absorbs one at or below it", () => {
    expect(RECOVER_ARTIST_PART_ABOVE_PENCE).toBe(2_500);
    expect(owesBackAfterPayout(2_501)).toBe(true);
    expect(owesBackAfterPayout(2_500)).toBe(false);
    expect(owesBackAfterPayout(0)).toBe(false);
  });
});

describe("adjustmentStatusForRefund", () => {
  it("follows the refund", () => {
    expect(adjustmentStatusForRefund("pending")).toBe("waiting_for_refund");
    expect(adjustmentStatusForRefund("failed")).toBe("refund_failed");
    expect(adjustmentStatusForRefund("succeeded")).toBe("to_review");
    expect(adjustmentStatusForRefund("cancelled")).toBe("void");
  });
});
