import type { IBidderPaddleReader } from "@auction/persistence/interfaces";
import type { Bid } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { resolvePaddleEndings } from "./bidder-paddle-endings.js";

const bidBy = (userId: string, entityId: string, over: Partial<Bid> = {}): Bid => ({
  id: `bid-${userId}`,
  lotId: "lot-1",
  placedByUserId: userId,
  buyerLegalEntityId: entityId,
  amount: "10.00",
  isWinning: false,
  isAutoBid: false,
  maxAutoBidAmount: null,
  createdAt: new Date("2026-11-26T10:00:00Z"),
  ...over,
});

function readerOf(rows: { userId: string; legalEntityId: string; paddleNumber: number }[]) {
  const paddlesForBidders = vi.fn().mockResolvedValue(rows);
  return { reader: { paddlesForBidders } satisfies IBidderPaddleReader, paddlesForBidders };
}

describe("resolvePaddleEndings", () => {
  it("masks 3-, 4- and 1-digit paddles to their last two digits", async () => {
    const { reader } = readerOf([
      { userId: "a", legalEntityId: "le-a", paddleNumber: 147 },
      { userId: "b", legalEntityId: "le-b", paddleNumber: 2048 },
      { userId: "c", legalEntityId: "le-c", paddleNumber: 7 },
    ]);
    const bids = [bidBy("a", "le-a"), bidBy("b", "le-b"), bidBy("c", "le-c")];
    const endings = await resolvePaddleEndings(reader, "sale-1", bids);
    expect(bids.map((bid) => endings.forBid(bid))).toEqual(["47", "48", "07"]);
  });

  it("reads once for every bid, not once per bid", async () => {
    const { reader, paddlesForBidders } = readerOf([]);
    const bids = [bidBy("a", "le-a"), bidBy("a", "le-a", { id: "again" }), bidBy("b", "le-b")];
    await resolvePaddleEndings(reader, "sale-1", bids);
    expect(paddlesForBidders).toHaveBeenCalledTimes(1);
    expect(paddlesForBidders).toHaveBeenCalledWith("sale-1", [
      { userId: "a", legalEntityId: "le-a" },
      { userId: "b", legalEntityId: "le-b" },
    ]);
  });

  it("matches the account the bid was placed for, so a clerk's bid shows the bidder's paddle", async () => {
    const { reader } = readerOf([{ userId: "buyer", legalEntityId: "le-b", paddleNumber: 31 }]);
    const onBehalf = bidBy("buyer", "le-b", { placedVia: "telephone", clerkUserId: "clerk-9" });
    const endings = await resolvePaddleEndings(reader, "sale-1", [onBehalf]);
    expect(endings.forBid(onBehalf)).toBe("31");
  });

  it("does not hand a person's paddle to the same person bidding as another account", async () => {
    const { reader } = readerOf([{ userId: "a", legalEntityId: "le-a", paddleNumber: 52 }]);
    const other = bidBy("a", "le-other");
    const endings = await resolvePaddleEndings(reader, "sale-1", [other]);
    expect(endings.forBid(other)).toBeNull();
  });

  it("resolves nothing for a lot outside a sale, without a reader, or without accounts", async () => {
    const { reader, paddlesForBidders } = readerOf([]);
    const bid = bidBy("a", "le-a");
    expect((await resolvePaddleEndings(reader, null, [bid])).forBid(bid)).toBeNull();
    expect((await resolvePaddleEndings(null, "sale-1", [bid])).forBid(bid)).toBeNull();
    const { buyerLegalEntityId: _omit, ...noAccount } = bid;
    expect(
      (await resolvePaddleEndings(reader, "sale-1", [noAccount])).forBid(noAccount),
    ).toBeNull();
    expect(paddlesForBidders).not.toHaveBeenCalled();
  });
});
