import type { PlaceBidWithIdempotencyOutcome } from "@auction/bidding-runtime";
import { lotBidderRef } from "@auction/bidding-runtime";
import type { Bid } from "@auction/types";
import { ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import type { AutoBidService } from "../auto-bid.service.js";
import { BiddingAutoBidHttpApplicationService } from "./bidding-auto-bid-http-application.service.js";
import { BiddingPlaceBidHttpApplicationService } from "./bidding-place-bid-http-application.service.js";

/**
 * B bids under A's maximum and A's proxy answers: the row placement hands back is A's, with A's
 * ceiling and accounts on it. What B reads, fresh or replayed, must not carry them.
 */
const leaderAnswer: Bid = {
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
  telephoneBookingId: "tb-1",
  createdAt: new Date("2026-11-24T10:00:00Z"),
};

const SECRETS = ["500.00", "10.00", "user-a", "le-a", "clerk-1", "tb-1"];

function expectNoSecrets(value: unknown) {
  const text = JSON.stringify(value);
  for (const secret of SECRETS) expect(text).not.toContain(secret);
}

/** Idempotent placement as the executor behaves: the first answer is cached as JSON and replayed. */
function idempotentPlacer(row: Bid) {
  const cache = new Map<string, string>();
  return {
    placeBid: vi.fn(),
    placeBidWithIdempotency: vi.fn(
      async (input: { idempotencyKey?: string }): Promise<PlaceBidWithIdempotencyOutcome> => {
        const key = input.idempotencyKey ?? "";
        const cached = cache.get(key);
        if (cached) return { type: "replay", body: JSON.parse(cached) as { data: Bid } };
        const body = { data: row };
        cache.set(key, JSON.stringify(body));
        return { type: "ok", body };
      },
    ),
  };
}

describe("POST /bids answer", () => {
  const input = { placedByUserId: "user-b", lotId: "lot-1", amount: 110, idempotencyKey: "k1" };

  it("shows another bidder's proxy answer without their maximum or ids, then replays it the same", async () => {
    const service = new BiddingPlaceBidHttpApplicationService(
      idempotentPlacer(leaderAnswer) as never,
    );
    const fresh = await service.placeBid(input);
    expect(fresh).toMatchObject({
      kind: "ok",
      data: {
        id: "bid-a2",
        amount: "120.00",
        bidderRef: lotBidderRef("lot-1", "user-a"),
        isViewerOwn: false,
        placedByUserId: null,
        maxAutoBidAmount: null,
        autoBidStepAmount: null,
      },
    });
    expectNoSecrets(fresh);

    const replay = await service.placeBid(input);
    expect(replay.kind).toBe("replay");
    expectNoSecrets(replay);
    if (replay.kind !== "replay" || fresh.kind !== "ok") return;
    expect(JSON.stringify(replay.data)).toBe(JSON.stringify(fresh.data));
  });

  it("gives the bidder their own maximum on their own row", async () => {
    const service = new BiddingPlaceBidHttpApplicationService(
      idempotentPlacer(leaderAnswer) as never,
    );
    const own = await service.placeBid({ ...input, placedByUserId: "user-a" });
    expect(own).toMatchObject({
      kind: "ok",
      data: { isViewerOwn: true, placedByUserId: "user-a", maxAutoBidAmount: "500.00" },
    });
    expect(JSON.stringify(own)).not.toContain("le-a");
  });
});

describe("PUT /lots/:id/auto-bid answer", () => {
  function serviceReturning(value: Bid | { maxAutoBidAmount: string }) {
    const autoBid = { setAutoBid: vi.fn(async () => ok(value)) } as unknown as AutoBidService;
    return new BiddingAutoBidHttpApplicationService(autoBid);
  }
  const input = {
    lotId: "lot-1",
    placedByUserId: "user-b",
    actingLegalEntityId: "le-b",
    maxAutoBidAmount: 115,
    autoBidStepAmount: 5,
  };

  it("shows another bidder's proxy answer without their maximum or ids", async () => {
    const outcome = await serviceReturning(leaderAnswer).setAutoBid(input);
    expect(outcome).toMatchObject({
      kind: "ok",
      data: { isViewerOwn: false, maxAutoBidAmount: null },
    });
    expectNoSecrets(outcome);
  });

  it("returns the caller's own settings as they are", async () => {
    const settings = { maxAutoBidAmount: "115.00", autoBidStepAmount: "5.00", isActive: true };
    const outcome = await serviceReturning(settings as never).setAutoBid(input);
    expect(outcome).toEqual({ kind: "ok", data: settings, status: 200 });
  });
});
