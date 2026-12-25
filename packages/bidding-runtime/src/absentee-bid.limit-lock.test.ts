import { err, ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { AbsenteeBidService } from "./absentee-bid.service.js";
import { BidError } from "./bid-error.js";

const lotId = "00000000-0000-4000-8000-0000000000c1";
const tx = { marker: "booking-transaction" };

function setup(
  opts: { lockedCheck?: ReturnType<typeof vi.fn>; insertFails?: unknown; lotOpened?: boolean } = {},
) {
  const calls: string[] = [];
  const absenteeBidRepo = {
    lockScheduledLot: vi.fn(async (_lotId: string, conn?: unknown) => {
      calls.push(conn === tx ? "lot-lock:in-tx" : "lot-lock:outside-tx");
      return opts.lotOpened ? null : { id: lotId, saleId: null, status: "scheduled" };
    }),
    insertScheduled: vi.fn(async (_input: unknown, conn?: unknown) => {
      calls.push(conn === tx ? "insert:in-tx" : "insert:outside-tx");
      if (opts.insertFails) throw opts.insertFails;
      return { id: "ab-1" };
    }),
    replaceScheduledAmount: vi.fn(async (_input: unknown, conn?: unknown) => {
      calls.push(conn === tx ? "replace:in-tx" : "replace:outside-tx");
      return { id: "ab-2" };
    }),
  };
  const placeBid = vi.fn(async () => ok({ id: "bid-1", placedByUserId: "user-1" }));
  const checkInTransaction =
    opts.lockedCheck ??
    vi.fn(async () => {
      calls.push("locked-check");
      return ok(undefined);
    });
  const gate = { check: vi.fn(async () => ok(undefined)), checkInTransaction, room: vi.fn() };
  const runner = {
    runInTransaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
  };
  const svc = new AbsenteeBidService(
    absenteeBidRepo as never,
    { placeBid } as never,
    {
      findById: vi.fn(async () => ({ id: lotId, saleId: null, status: "scheduled" })),
    } as never,
    { findById: vi.fn(async () => ({ status: "approved" })) } as never,
    null,
    { assertSelfServiceEligible: vi.fn(async () => ok(undefined)) } as never,
    { resolve: vi.fn(async () => ({ allowed: true })) } as never,
    gate as never,
    null,
    null,
    runner as never,
  );
  return { svc, absenteeBidRepo, gate, calls, placeBid };
}

const input = { userId: "user-1", lotId, buyerLegalEntityId: "le-1", maxAmount: 5_000 };

describe("booking an absentee maximum against the organisation limit", () => {
  it("takes the lot lock, then decides the limit, before the row is written", async () => {
    const { svc, calls, gate } = setup();

    const result = await svc.schedule(input);

    expect(result.isOk()).toBe(true);
    expect(gate.checkInTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ legalEntityId: "le-1", amount: 5_000 }),
    );
    expect(calls).toEqual(["lot-lock:in-tx", "locked-check", "insert:in-tx"]);
  });

  it("refuses without booking when the locked check finds the limit used up", async () => {
    const lockedCheck = vi.fn(async () =>
      err(new BidError("over the limit", 403, "organisation_bidding_limit_exceeded")),
    );
    const { svc, absenteeBidRepo } = setup({ lockedCheck });

    const result = await svc.schedule(input);

    expect(result.isErr() && result.error.code).toBe("organisation_bidding_limit_exceeded");
    expect(absenteeBidRepo.insertScheduled).not.toHaveBeenCalled();
  });

  it("checks a replacing maximum under the lock too", async () => {
    const { svc, calls } = setup({ insertFails: { code: "23505" } });

    const result = await svc.schedule(input);

    expect(result.isOk()).toBe(true);
    expect(calls).toEqual([
      "lot-lock:in-tx",
      "locked-check",
      "insert:in-tx",
      "lot-lock:in-tx",
      "locked-check",
      "replace:in-tx",
    ]);
  });

  it("books nothing when the lot opened before the lock, and bids on the open lot instead", async () => {
    const { svc, absenteeBidRepo, gate, placeBid } = setup({ lotOpened: true });

    await svc.schedule(input);

    expect(absenteeBidRepo.insertScheduled).not.toHaveBeenCalled();
    expect(gate.checkInTransaction).not.toHaveBeenCalled();
    expect(placeBid).toHaveBeenCalled();
  });
});
