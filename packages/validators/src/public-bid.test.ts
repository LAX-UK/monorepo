import type { Bid } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  bidPlacedFrameForViewer,
  encodeBidPlacedPublicRedisMessage,
  parseLotRealtimeRedisMessage,
} from "./lot-realtime-events.js";
import { toPublicBid } from "./public-bid.js";

/** A's proxy answering B: the row carries A's ceiling and accounts. */
const leaderRow: Bid = {
  id: "bid-a2",
  lotId: "lot-1",
  placedByUserId: "user-a",
  buyerLegalEntityId: "le-a",
  amount: "120.00",
  isWinning: true,
  isAutoBid: true,
  maxAutoBidAmount: "500.00",
  autoBidStepAmount: "10.00",
  placedVia: "telephone",
  telephoneBookingId: "tb-1",
  clerkUserId: "clerk-1",
  createdAt: new Date("2026-11-24T10:00:00Z"),
};

const SECRETS = ["500.00", "10.00", "user-a", "le-a", "tb-1", "clerk-1"];

describe("toPublicBid", () => {
  it.each([
    ["an anonymous viewer", undefined],
    ["another bidder", "user-b"],
  ])("shows %s the bid without the maximum, step, accounts or ids", (_name, userId) => {
    const bid = toPublicBid(leaderRow, "ref-a", { userId }, "47");
    expect(bid).toStrictEqual({
      id: "bid-a2",
      lotId: "lot-1",
      amount: "120.00",
      isWinning: true,
      isAutoBid: true,
      placedVia: "telephone",
      createdAt: leaderRow.createdAt,
      bidderRef: "ref-a",
      isViewerOwn: false,
      paddleEnding: "47",
      placedByUserId: null,
      maxAutoBidAmount: null,
      autoBidStepAmount: null,
    });
    const text = JSON.stringify(bid);
    for (const secret of SECRETS) expect(text).not.toContain(secret);
  });

  it("gives the bidder their own maximum and step, but not the account or clerk", () => {
    const bid = toPublicBid(leaderRow, "ref-a", { userId: "user-a" });
    expect(bid).toMatchObject({
      isViewerOwn: true,
      placedByUserId: "user-a",
      maxAutoBidAmount: "500.00",
      autoBidStepAmount: "10.00",
    });
    const text = JSON.stringify(bid);
    for (const secret of ["le-a", "tb-1", "clerk-1"]) expect(text).not.toContain(secret);
  });

  it("never treats a row without an owner as the anonymous viewer's", () => {
    const { placedByUserId: _omit, ...ownerless } = leaderRow;
    expect(toPublicBid(ownerless, "ref", { userId: undefined }).isViewerOwn).toBe(false);
    expect(toPublicBid(ownerless, "ref", { userId: "" }).isViewerOwn).toBe(false);
  });
});

describe("bid_placed on the channel", () => {
  it("strips a whole bid row down to the contract when it is encoded", () => {
    const encoded = encodeBidPlacedPublicRedisMessage({
      lotId: "lot-1",
      // A whole row handed over by mistake: the encoder keeps only what the contract lists.
      bid: { ...leaderRow, bidderRef: "ref-a", paddleEnding: "47", paddleNumber: 1047 } as never,
      currentPrice: "120.00",
    });
    const bid = (JSON.parse(encoded) as { bid: Record<string, unknown> }).bid;
    expect(Object.keys(bid).sort()).toEqual(
      [
        "amount",
        "autoBidStepAmount",
        "bidderRef",
        "id",
        "isAutoBid",
        "paddleEnding",
        "placedByUserId",
        "placedVia",
      ].sort(),
    );
    for (const secret of ["500.00", "le-a", "tb-1", "clerk-1"])
      expect(encoded).not.toContain(secret);
  });

  function frameFor(viewer: Parameters<typeof bidPlacedFrameForViewer>[1]) {
    const message = parseLotRealtimeRedisMessage(
      JSON.parse(
        encodeBidPlacedPublicRedisMessage({
          lotId: "lot-1",
          bid: {
            id: "bid-a2",
            amount: "120.00",
            placedByUserId: "user-a",
            bidderRef: "ref-a",
            paddleEnding: "47",
            isAutoBid: true,
            autoBidStepAmount: "10.00",
            placedVia: "web",
          },
          currentPrice: "120.00",
          outbidUserId: "user-b",
        }),
      ),
    );
    if (!message || message.type !== "bid_placed" || "sealed" in message) throw new Error("bad");
    return bidPlacedFrameForViewer(message, viewer);
  }

  it("names nobody to an anonymous viewer", () => {
    const frame = frameFor({ canSeeBidders: false });
    expect(frame.bid).toStrictEqual({
      id: "bid-a2",
      amount: "120.00",
      bidderId: "ref-a",
      bidderRef: "ref-a",
      isViewerOwn: false,
      isAutoBid: true,
      placedVia: "web",
      paddleEnding: "47",
    });
    expect(frame).not.toHaveProperty("outbidUserId");
  });

  it("never carries a full paddle number to a public socket", () => {
    const text = JSON.stringify(frameFor({ canSeeBidders: false }));
    expect(text).not.toContain("1047");
    expect(text).not.toContain("paddleNumber");
  });

  it("keeps the bidder and the displaced bidder for staff who may see bidders", () => {
    const frame = frameFor({ userId: "clerk-9", canSeeBidders: true });
    expect(frame.bid.placedByUserId).toBe("user-a");
    expect(frame.outbidUserId).toBe("user-b");
  });
});
