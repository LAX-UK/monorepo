import { err, ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { AbsenteeBidService } from "./absentee-bid.service.js";
import { BidError } from "./bid-error.js";

const lotId = "00000000-0000-4000-8000-0000000000a2";

function setup(options: { suspended: boolean; replayError?: BidError }) {
  const absenteeBidRepo = {
    insertScheduled: vi.fn(async () => ({ id: "ab-1" })),
    expireStaleExecutingLeases: vi.fn(),
    listStaleExecuting: vi.fn(async () => []),
    listScheduledForLot: vi.fn(async () => [
      {
        id: "ab-1",
        lotId,
        userId: "user-1",
        buyerLegalEntityId: "le-1",
        maxAmount: "100.00",
        status: "scheduled",
      },
    ]),
    markVoided: vi.fn(),
    markLost: vi.fn(),
    claimExecuting: vi.fn(async () => true),
    markExecuted: vi.fn(),
  };
  const lotRepo = {
    findById: vi.fn(async () => ({
      id: lotId,
      status: "active",
      currentPrice: "10.00",
      minBidIncrement: "1.00",
    })),
  };
  const bidPlacer = {
    placeBid: vi.fn(async () =>
      options.replayError ? err(options.replayError) : ok({ id: "bid-1" }),
    ),
  };
  const identityGate = { assertSelfServiceEligible: vi.fn(async () => ok(undefined)) };
  const suspensionGate = {
    assertCanBid: vi.fn(async () =>
      options.suspended
        ? err(new BidError("Account suspended", 403, "account_suspended"))
        : ok(undefined),
    ),
  };
  const svc = new AbsenteeBidService(
    absenteeBidRepo as never,
    bidPlacer as never,
    lotRepo as never,
    {} as never,
    { findByInternalPlacementKey: vi.fn(async () => null) } as never,
    identityGate as never,
    {} as never,
    undefined,
    null,
    suspensionGate as never,
  );
  return { svc, absenteeBidRepo, identityGate, suspensionGate };
}

describe("AbsenteeBidService and suspended accounts", () => {
  it("refuses to schedule a maximum for a suspended account, before any other check", async () => {
    const { svc, absenteeBidRepo, identityGate } = setup({ suspended: true });

    const result = await svc.schedule({
      userId: "user-1",
      lotId,
      buyerLegalEntityId: "le-1",
      maxAmount: 50,
    });

    expect(result.isErr() && [result.error.status, result.error.code]).toEqual([
      403,
      "account_suspended",
    ]);
    expect(identityGate.assertSelfServiceEligible).not.toHaveBeenCalled();
    expect(absenteeBidRepo.insertScheduled).not.toHaveBeenCalled();
  });

  it("voids, rather than marks lost, a replayed bid refused because the account is suspended", async () => {
    const { svc, absenteeBidRepo } = setup({
      suspended: false,
      replayError: new BidError("Account suspended", 403, "account_suspended"),
    });

    await svc.replayScheduledForLot(lotId);

    expect(absenteeBidRepo.markVoided).toHaveBeenCalledWith("ab-1", "account_suspended");
    expect(absenteeBidRepo.markLost).not.toHaveBeenCalled();
  });

  it("still marks a replayed bid lost for any other refusal", async () => {
    const { svc, absenteeBidRepo } = setup({
      suspended: false,
      replayError: new BidError("Bid too low", 409, "bid_too_low"),
    });

    await svc.replayScheduledForLot(lotId);

    expect(absenteeBidRepo.markLost).toHaveBeenCalledWith("ab-1", "bid_too_low");
    expect(absenteeBidRepo.markVoided).not.toHaveBeenCalled();
  });
});
