import { err, ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { AbsenteeBidService } from "./absentee-bid.service.js";

const lotId = "00000000-0000-4000-8000-0000000000b1";

function setup(lotStatus: "active" | "scheduled", placeResult?: ReturnType<typeof err>) {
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
    null,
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
  it("is placed now, as a live maximum, and not parked as a scheduled row", async () => {
    const { svc, absenteeBidRepo, bidPlacer } = setup("active");

    const result = await svc.schedule(input);

    expect(result.isOk() && result.value.id).toBe("bid-1");
    expect(absenteeBidRepo.insertScheduled).not.toHaveBeenCalled();
    expect(bidPlacer.placeBid).toHaveBeenCalledWith({
      placedByUserId: "user-1",
      buyerLegalEntityId: "le-1",
      lotId,
      amount: 41_000,
      maxAutoBidAmount: 56_000,
    });
  });

  it("is refused, naming the next bid, when the maximum cannot reach it", async () => {
    const { svc, absenteeBidRepo, bidPlacer } = setup("active");

    const result = await svc.schedule({ ...input, maxAmount: 40_500 });

    expect(result.isErr() && [result.error.status, result.error.code]).toEqual([
      400,
      "maximum_below_next_bid",
    ]);
    expect(result.isErr() && result.error.message).toContain("41000.00");
    expect(bidPlacer.placeBid).not.toHaveBeenCalled();
    expect(absenteeBidRepo.insertScheduled).not.toHaveBeenCalled();
  });

  it("carries the bid pipeline's own refusal through", async () => {
    const { svc } = setup(
      "active",
      err({ message: "Your KYC is not complete", status: 403, code: "kyc_required" }),
    );

    const result = await svc.schedule(input);

    expect(result.isErr() && [result.error.status, result.error.code]).toEqual([
      403,
      "kyc_required",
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
