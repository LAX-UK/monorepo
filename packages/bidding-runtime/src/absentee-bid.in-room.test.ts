import type { SaleDeliveryMode } from "@auction/types";
import { ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import {
  ABSENTEE_CLOSED_CODE,
  ABSENTEE_CLOSED_MESSAGE,
  AbsenteeBidService,
} from "./absentee-bid.service.js";

const lotId = "00000000-0000-4000-8000-0000000000c1";
const START = new Date("2026-06-01T19:00:00Z");
const BEFORE = new Date("2026-06-01T18:59:00Z");
const AT_START = new Date("2026-06-01T19:00:00Z");

const input = { userId: "user-1", lotId, buyerLegalEntityId: "le-1", maxAmount: 56_000 };

function setup(opts: {
  mode: SaleDeliveryMode | null;
  lotStatus?: "scheduled" | "active";
  now?: Date;
}) {
  const absenteeBidRepo = {
    insertScheduled: vi.fn(async () => ({ id: "ab-1" })),
    listScheduledForLot: vi.fn(async () => [
      { id: "ab-1", userId: "user-1", buyerLegalEntityId: "le-1", maxAmount: "56000.00" },
    ]),
    expireStaleExecutingLeases: vi.fn(async () => undefined),
    claimExecuting: vi.fn(async () => true),
    markExecuted: vi.fn(async () => undefined),
    markLost: vi.fn(async () => undefined),
  };
  const lotRepo = {
    findById: vi.fn(async () => ({
      id: lotId,
      saleId: "sale-1",
      status: opts.lotStatus ?? "scheduled",
      startTime: START,
      currentPrice: "40000.00",
      minBidIncrement: "1000.00",
    })),
  };
  const bidPlacer = { placeBid: vi.fn(async () => ok({ id: "bid-1" })) };
  const saleModeLookup = { findSaleModeForLot: vi.fn(async () => opts.mode) };
  const svc = new AbsenteeBidService(
    absenteeBidRepo as never,
    bidPlacer as never,
    lotRepo as never,
    { findById: vi.fn(async () => ({ status: "approved" })) } as never,
    null,
    { assertSelfServiceEligible: vi.fn(async () => ok(undefined)) } as never,
    { resolve: vi.fn(async () => ({ allowed: true })) } as never,
    { check: vi.fn(async () => ok(undefined)) } as never,
    null,
    null,
    null,
    saleModeLookup,
    () => opts.now ?? BEFORE,
  );
  return { svc, absenteeBidRepo, bidPlacer };
}

describe("an absentee bid on an in-room-only sale", () => {
  it("is parked while the lot waits for the sale to start", async () => {
    const { svc, absenteeBidRepo, bidPlacer } = setup({ mode: "onsite" });

    const result = await svc.schedule(input);

    expect(result.isOk() && result.value).toEqual({ id: "ab-1" });
    expect(absenteeBidRepo.insertScheduled).toHaveBeenCalledOnce();
    expect(bidPlacer.placeBid).not.toHaveBeenCalled();
  });

  it("is refused once the sale start has passed, though the lot is still scheduled", async () => {
    const { svc, absenteeBidRepo, bidPlacer } = setup({ mode: "onsite", now: AT_START });

    const result = await svc.schedule(input);

    expect(result.isErr() && result.error).toEqual({
      message: ABSENTEE_CLOSED_MESSAGE,
      status: 409,
      code: ABSENTEE_CLOSED_CODE,
    });
    expect(ABSENTEE_CLOSED_MESSAGE).toBe("Absentee bids closed when the sale started.");
    expect(absenteeBidRepo.insertScheduled).not.toHaveBeenCalled();
    expect(bidPlacer.placeBid).not.toHaveBeenCalled();
  });

  it("is refused on an open lot instead of placing a live online bid", async () => {
    const { svc, absenteeBidRepo, bidPlacer } = setup({ mode: "onsite", lotStatus: "active" });

    const result = await svc.schedule(input);

    expect(result.isErr() && result.error.code).toBe(ABSENTEE_CLOSED_CODE);
    expect(bidPlacer.placeBid).not.toHaveBeenCalled();
    expect(absenteeBidRepo.insertScheduled).not.toHaveBeenCalled();
  });

  it("still replays the booked maximum as an absentee placement when the lot opens", async () => {
    const { svc, absenteeBidRepo, bidPlacer } = setup({
      mode: "onsite",
      lotStatus: "active",
      now: AT_START,
    });

    await svc.replayScheduledForLot(lotId);

    expect(absenteeBidRepo.claimExecuting).toHaveBeenCalledOnce();
    expect(bidPlacer.placeBid).toHaveBeenCalledWith(
      expect.objectContaining({
        lotId,
        amount: 41_000,
        maxAutoBidAmount: 56_000,
        placement: { placedVia: "absentee" },
      }),
    );
    expect(absenteeBidRepo.markExecuted).toHaveBeenCalledWith("ab-1", "bid-1");
  });
});

describe.each(["online", "hybrid"] as const)("an absentee bid on a %s sale", (mode) => {
  it("is placed live on an open lot, as before", async () => {
    const { svc, bidPlacer } = setup({ mode, lotStatus: "active", now: AT_START });

    const result = await svc.schedule({ ...input, idempotencyKey: "k1" });

    expect(result.isOk()).toBe(true);
    expect(bidPlacer.placeBid).toHaveBeenCalledWith(
      expect.objectContaining({ openingMaximum: true, maxAutoBidAmount: 56_000 }),
    );
  });

  it("is parked on a scheduled lot even after the lot's start time", async () => {
    const { svc, absenteeBidRepo } = setup({ mode, now: AT_START });

    const result = await svc.schedule(input);

    expect(result.isOk() && result.value).toEqual({ id: "ab-1" });
    expect(absenteeBidRepo.insertScheduled).toHaveBeenCalledOnce();
  });
});

it("treats a lot with no sale as before", async () => {
  const { svc, bidPlacer } = setup({ mode: null, lotStatus: "active" });
  const result = await svc.schedule(input);
  expect(result.isOk()).toBe(true);
  expect(bidPlacer.placeBid).toHaveBeenCalledOnce();
});
