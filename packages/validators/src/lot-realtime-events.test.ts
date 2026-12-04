import { LOT_ENDED_UNNAMED } from "@auction/types";
import { describe, expect, it } from "vitest";
import { parseBidUpdateFromRealtimeRaw } from "./lot-bid-update.js";
import {
  bidPlacedRedisMessageToBidUpdate,
  encodeBidPlacedPublicRedisMessage,
  encodeBidPlacedSealedRedisMessage,
  encodeLotHistoryChangedRedisMessage,
  encodeLotOpenedRedisMessage,
  lotEndedFrameForViewer,
  parseLotRealtimeRedisMessage,
  sealedBidPlacedHasNoBidderIdentity,
} from "./lot-realtime-events.js";

describe("lot realtime redis contract", () => {
  it("round-trips public bid_placed through encode and parse", () => {
    const raw = encodeBidPlacedPublicRedisMessage({
      lotId: "lot-1",
      currentPrice: "120.00",
      bid: {
        id: "bid-1",
        amount: "120.00",
        placedByUserId: "user-1",
        isAutoBid: false,
      },
      bidCount: 3,
      reserveMet: true,
    });
    const parsed = parseLotRealtimeRedisMessage(JSON.parse(raw));
    expect(parsed?.type).toBe("bid_placed");
    if (!parsed) throw new Error("expected parsed message");
    expect(sealedBidPlacedHasNoBidderIdentity(parsed)).toBe(false);
    const update = bidPlacedRedisMessageToBidUpdate(parsed);
    expect(update?.bidderId).toBe("user-1");
    expect(update?.currentPrice).toBe("120.00");
    expect(parseBidUpdateFromRealtimeRaw(JSON.parse(raw))?.bidId).toBe("bid-1");
  });

  it("sealed bid_placed omits bidder identity", () => {
    const raw = encodeBidPlacedSealedRedisMessage("lot-sealed");
    const parsed = parseLotRealtimeRedisMessage(JSON.parse(raw));
    expect(parsed).not.toBeNull();
    if (!parsed) throw new Error("expected parsed message");
    expect(sealedBidPlacedHasNoBidderIdentity(parsed)).toBe(true);
    expect(bidPlacedRedisMessageToBidUpdate(parsed)).toBeNull();
  });

  it("lot_history_changed names only the lot: no bidder and no paddle", () => {
    const raw = encodeLotHistoryChangedRedisMessage({ lotId: "lot-1" });
    const expected = { type: "lot_history_changed", lotId: "lot-1" };
    expect(JSON.parse(raw)).toEqual(expected);
    expect(parseLotRealtimeRedisMessage(JSON.parse(raw))).toEqual(expected);
  });

  it("lot_opened round-trips and carries nothing but the lot and when it opened", () => {
    const raw = encodeLotOpenedRedisMessage({
      lotId: "lot-1",
      openedAt: "2026-11-25T16:40:10.000Z",
    });
    const expected = { type: "lot_opened", lotId: "lot-1", openedAt: "2026-11-25T16:40:10.000Z" };
    expect(JSON.parse(raw)).toEqual(expected);
    expect(parseLotRealtimeRedisMessage(JSON.parse(raw))).toEqual(expected);
  });

  it("lot_opened drops anything a publisher adds beyond its fields", () => {
    const parsed = parseLotRealtimeRedisMessage({
      type: "lot_opened",
      lotId: "lot-1",
      currentPrice: "100.00",
      bidderId: "user-1",
    });
    expect(parsed).toEqual({ type: "lot_opened", lotId: "lot-1" });
  });

  it("lot_opened needs a lot id", () => {
    expect(parseLotRealtimeRedisMessage({ type: "lot_opened" })).toBeNull();
  });
});

describe("lot_ended frame per viewer", () => {
  const message = parseLotRealtimeRedisMessage({
    type: "lot_ended",
    lotId: "lot-1",
    winnerId: "winner-1",
    bidId: "bid-1",
    currentPrice: "900.00",
    status: "ended",
    outcome: "sold",
    buyerLegalEntityId: "account-1",
  });
  if (message?.type !== "lot_ended") throw new Error("the fixture is a lot_ended message");

  it("keeps only the fields the contract lists", () => {
    expect(message).not.toHaveProperty("buyerLegalEntityId");
  });

  it("names the winner to the winner and to staff who run sales", () => {
    for (const viewer of [
      { userId: "winner-1", canSeeBidders: false },
      { userId: "clerk-1", canSeeBidders: true },
    ]) {
      expect(lotEndedFrameForViewer(message, viewer)).toMatchObject({
        winnerId: "winner-1",
        bidId: "bid-1",
      });
    }
  });

  it("names nobody to anyone else, and still says how the lot ended", () => {
    for (const viewer of [
      { canSeeBidders: false },
      { userId: "someone-else", canSeeBidders: false },
    ]) {
      const frame = lotEndedFrameForViewer(message, viewer);
      // Older pages read a sold lot only from a string in each: a word, never an id.
      expect(frame).toMatchObject({
        outcome: "sold",
        currentPrice: "900.00",
        winnerId: LOT_ENDED_UNNAMED,
        bidId: LOT_ENDED_UNNAMED,
      });
      expect(JSON.stringify(frame)).not.toContain("winner-1");
      expect(JSON.stringify(frame)).not.toContain("bid-1");
    }
  });

  it("does not take a signed-out viewer for the winner of a lot with no winner", () => {
    const unsold = { ...message, winnerId: null, outcome: "no_sale" as const };
    const frame = lotEndedFrameForViewer(unsold, { userId: null, canSeeBidders: false });
    expect(frame).not.toHaveProperty("winnerId");
    expect(frame).not.toHaveProperty("bidId");
  });
});
