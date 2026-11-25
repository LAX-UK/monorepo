import type { Bid } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  bidderRefForBid,
  lotBidderRef,
  publicBidForViewer,
  realtimeBidRecord,
} from "./public-bid-projection.js";

const row: Bid = {
  id: "bid-a2",
  lotId: "lot-1",
  placedByUserId: "user-a",
  buyerLegalEntityId: "le-a",
  amount: "120.00",
  isWinning: true,
  isAutoBid: true,
  maxAutoBidAmount: "500.00",
  autoBidStepAmount: "10.00",
  placedVia: "web",
  clerkUserId: "clerk-1",
  createdAt: new Date("2026-11-24T10:00:00Z"),
};

describe("public bid projection", () => {
  it("uses the same per-lot reference as the lot's bid history", () => {
    expect(bidderRefForBid(row)).toBe(lotBidderRef("lot-1", "user-a"));
    expect(lotBidderRef("lot-2", "user-a")).not.toBe(lotBidderRef("lot-1", "user-a"));
  });

  it("puts no maximum, account or clerk on the realtime channel", () => {
    const record = realtimeBidRecord(row);
    expect(record).toStrictEqual({
      id: "bid-a2",
      amount: "120.00",
      placedByUserId: "user-a",
      bidderRef: lotBidderRef("lot-1", "user-a"),
      isAutoBid: true,
      autoBidStepAmount: "10.00",
      placedVia: "web",
    });
  });

  it("puts only the paddle's last two digits on the channel and in the public read", () => {
    expect(realtimeBidRecord(row, "47").paddleEnding).toBe("47");
    expect(realtimeBidRecord(row)).not.toHaveProperty("paddleEnding");
    const rival = publicBidForViewer(row, { userId: "user-b" }, "47");
    expect(rival).toMatchObject({
      paddleEnding: "47",
      placedByUserId: null,
      maxAutoBidAmount: null,
    });
    expect(publicBidForViewer(row, { userId: "user-b" }).paddleEnding).toBeNull();
    // A rival's read never carries the account, the clerk or the maximum.
    for (const secret of ["le-a", "clerk-1", "500.00", "user-a"]) {
      expect(JSON.stringify(rival)).not.toContain(secret);
    }
  });

  it("projects for the viewer with the computed reference", () => {
    expect(publicBidForViewer(row, { userId: "user-b" })).toMatchObject({
      bidderRef: lotBidderRef("lot-1", "user-a"),
      isViewerOwn: false,
      maxAutoBidAmount: null,
    });
    expect(publicBidForViewer(row, { userId: "user-a" }).maxAutoBidAmount).toBe("500.00");
  });
});
