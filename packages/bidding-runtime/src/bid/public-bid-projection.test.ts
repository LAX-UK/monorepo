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

  it("projects for the viewer with the computed reference", () => {
    expect(publicBidForViewer(row, { userId: "user-b" })).toMatchObject({
      bidderRef: lotBidderRef("lot-1", "user-a"),
      isViewerOwn: false,
      maxAutoBidAmount: null,
    });
    expect(publicBidForViewer(row, { userId: "user-a" }).maxAutoBidAmount).toBe("500.00");
  });
});
