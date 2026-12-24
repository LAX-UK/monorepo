import { err, ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { AbsenteeBidService } from "./absentee-bid.service.js";

const lotId = "00000000-0000-4000-8000-0000000000b1";

function setup(
  lotStatus: "active" | "scheduled",
  placeResult?: ReturnType<typeof err> | ReturnType<typeof ok>,
  bidRepo: unknown = null,
) {
  const absenteeBidRepo = {
    insertScheduled: vi.fn(async () => ({ id: "ab-1" })),
  };
  const lotRepo = {
    findById: vi.fn(async () => ({
      id: lotId,
      saleId: null,
      status: lotStatus,
      currentPrice: "40000.00",
      minBidIncrement: "1000.00",
    })),
  };
  const bidPlacer = {
    placeBid: vi.fn(async () => placeResult ?? ok({ id: "bid-1" })),
  };
  const svc = new AbsenteeBidService(
    absenteeBidRepo as never,
    bidPlacer as never,
    lotRepo as never,
    { findById: vi.fn(async () => ({ status: "approved" })) } as never,
    bidRepo as never,
    { assertSelfServiceEligible: vi.fn(async () => ok(undefined)) } as never,
    { resolve: vi.fn(async () => ({ allowed: true })) } as never,
    { check: vi.fn(async () => ok(undefined)) } as never,
  );
  return { svc, absenteeBidRepo, bidPlacer };
}

const input = {
  userId: "user-1",
  lotId,
  buyerLegalEntityId: "le-1",
  maxAmount: 56_000,
};

describe("a first maximum on a lot that is already open", () => {
  it("is placed as a live maximum, the opening bid left to the pipeline", async () => {
    const { svc, absenteeBidRepo, bidPlacer } = setup(
      "active",
      ok({ id: "bid-1", buyerLegalEntityId: "le-1", isWinning: true, amount: "41000.00" }),
    );

    const result = await svc.schedule({ ...input, idempotencyKey: "k1" });

    expect(result.isOk() && result.value).toEqual({
      id: "bid-1",
      position: "leading",
      currentPrice: "41000.00",
    });
    expect(absenteeBidRepo.insertScheduled).not.toHaveBeenCalled();
    expect(bidPlacer.placeBid).toHaveBeenCalledWith({
      placedByUserId: "user-1",
      buyerLegalEntityId: "le-1",
      lotId,
      amount: 56_000,
      maxAutoBidAmount: 56_000,
      openingMaximum: true,
      internalPlacementKey: `maximum:user-1:${lotId}:k1`,
      amountChannel: "absentee",
    });
  });

  it("reports the own bid and an outbid position when a rival maximum answers", async () => {
    const own = { id: "bid-own", buyerLegalEntityId: "le-1" };
    const { svc } = setup(
      "active",
      ok({ id: "bid-rival", buyerLegalEntityId: "le-2", isWinning: true, amount: "57000.00" }),
      { findByInternalPlacementKey: vi.fn(async () => own) },
    );

    const result = await svc.schedule(input);

    expect(result.isOk() && result.value).toEqual({
      id: "bid-own",
      position: "outbid",
      currentPrice: "57000.00",
    });
  });

  it("carries the refusal of the pipeline through with its details", async () => {
    const { svc } = setup(
      "active",
      err({
        message: "too low",
        status: 400,
        code: "maximum_below_next_bid",
        details: { nextBidAmount: "41000.00" },
      }),
    );

    const result = await svc.schedule({ ...input, maxAmount: 40_500 });

    expect(result.isErr() && [result.error.code, result.error.details]).toEqual([
      "maximum_below_next_bid",
      { nextBidAmount: "41000.00" },
    ]);
  });

  it("still books a maximum for a lot that has not opened", async () => {
    const { svc, absenteeBidRepo, bidPlacer } = setup("scheduled");

    const result = await svc.schedule(input);

    expect(result.isOk() && result.value.id).toBe("ab-1");
    expect(absenteeBidRepo.insertScheduled).toHaveBeenCalledOnce();
    expect(bidPlacer.placeBid).not.toHaveBeenCalled();
  });
});
