import type { Database } from "@auction/db";
import { ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { AbsenteeBidService } from "./absentee-bid.service.js";
import type { LargeBidConfirmMode } from "./bid/bid-amount-guard.decision.js";
import { BidAmountGuard } from "./bid/bid-amount-guard.js";
import { HmacLargeBidConfirmationTokens } from "./bid/large-bid-confirmation.tokens.js";

const lotId = "00000000-0000-4000-8000-0000000000d1";
const tx = { marker: "booking-transaction" } as unknown as Database;
const CEILING = "100000000.00";

function setup(
  options: {
    mode?: LargeBidConfirmMode;
    status?: "scheduled" | "active";
    noRunner?: boolean;
  } = {},
) {
  const calls: string[] = [];
  let inTransaction = false;
  const used = new Set<string>();
  const lotRow = {
    id: lotId,
    saleId: null,
    status: options.status ?? "scheduled",
    auctionType: "english",
    startingPrice: "2500.00",
    currentPrice: "2500.00",
    minBidIncrement: "100.00",
    marketingDetails: {},
  };
  const absenteeBidRepo = {
    // The lot comes back from the lock itself, read on the transaction connection.
    lockScheduledLot: vi.fn(async (_lotId: string, conn: unknown) => {
      calls.push(conn === tx ? "lot-lock:in-tx" : "lot-lock:outside-tx");
      return lotRow;
    }),
    insertScheduled: vi.fn(async () => {
      calls.push("insert");
      return { id: "ab-1" };
    }),
    replaceScheduledAmount: vi.fn(async () => ({ id: "ab-2" })),
    expireStaleExecutingLeases: vi.fn(async () => undefined),
    listScheduledForLot: vi.fn(async () => [] as unknown[]),
    claimExecuting: vi.fn(async () => true),
    markExecuted: vi.fn(async () => undefined),
    markLost: vi.fn(async () => undefined),
    markVoided: vi.fn(async () => undefined),
  };
  const claim = vi.fn(async (tokenId: string, conn: Database) => {
    calls.push(conn === tx ? "claim:in-tx" : "claim:outside-tx");
    if (used.has(tokenId)) return false;
    used.add(tokenId);
    return true;
  });
  const observed: string[] = [];
  const guard = new BidAmountGuard({
    ceilings: {
      forLot: async () => CEILING,
      forLots: async () => new Map(),
      platformDefault: async () => CEILING,
    },
    lots: { findById: async () => lotRow as never },
    tokens: new HmacLargeBidConfirmationTokens({ secret: "k".repeat(40) }),
    uses: { claim },
    mode: options.mode ?? "enforce",
    observer: {
      record: (event) => {
        calls.push(`observed:${event.outcome}`);
        observed.push(event.outcome);
      },
    },
    domainEventSink: null,
  });
  const placeBid = vi.fn(async () => ok({ id: "bid-1", placedByUserId: "user-1" }));
  const gate = {
    check: vi.fn(async () => ok(undefined)),
    checkInTransaction: vi.fn(async () => {
      calls.push("limits");
      return ok(undefined);
    }),
    room: vi.fn(),
  };
  const svc = new AbsenteeBidService(
    absenteeBidRepo as never,
    { placeBid } as never,
    {
      // A pool read while the transaction (and so the lot lock) is open is the bug this guards.
      findById: vi.fn(async () => {
        if (inTransaction) calls.push("lot-read:pool-during-lock");
        return lotRow;
      }),
    } as never,
    { findById: vi.fn(async () => ({ status: "approved" })) } as never,
    null,
    { assertSelfServiceEligible: vi.fn(async () => ok(undefined)) } as never,
    { resolve: vi.fn(async () => ({ allowed: true })) } as never,
    gate as never,
    null,
    null,
    options.noRunner
      ? null
      : ({
          runInTransaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => {
            inTransaction = true;
            try {
              return await fn(tx);
            } finally {
              inTransaction = false;
            }
          }),
        } as never),
    null,
    () => new Date("2026-12-21T12:00:00Z"),
    undefined,
    guard,
  );
  return { svc, absenteeBidRepo, placeBid, calls, observed, claim };
}

const base = { userId: "user-1", lotId, buyerLegalEntityId: "le-1" };

describe("booking an absentee maximum under the amount guard", () => {
  it("refuses a maximum above the ceiling and books nothing", async () => {
    const { svc, absenteeBidRepo } = setup();
    const result = await svc.schedule({ ...base, maxAmount: 150_000_000 });
    expect(result.isErr()).toBe(true);
    expect(result._unsafeUnwrapErr()).toMatchObject({
      status: 400,
      code: "bid_above_ceiling",
      details: { ceiling: CEILING },
    });
    expect(absenteeBidRepo.insertScheduled).not.toHaveBeenCalled();
  });

  it("asks for a confirmation of a large maximum, with a token, before booking", async () => {
    const { svc, absenteeBidRepo } = setup();
    const result = await svc.schedule({ ...base, maxAmount: 56_000 });
    const error = result._unsafeUnwrapErr();
    expect(error).toMatchObject({ status: 409, code: "large_bid_confirmation_required" });
    expect(error.details).toMatchObject({ amount: "56000.00", referenceKind: "next_bid" });
    expect(absenteeBidRepo.insertScheduled).not.toHaveBeenCalled();
  });

  it("books it with the token: the ceiling, the limits, then the confirmation, then the row", async () => {
    const { svc, absenteeBidRepo, calls } = setup();
    const asked = (await svc.schedule({ ...base, maxAmount: 56_000 }))._unsafeUnwrapErr();
    calls.length = 0;
    const result = await svc.schedule({
      ...base,
      maxAmount: 56_000,
      largeBidConfirmation: asked.details?.confirmationToken ?? "",
    });
    expect(result._unsafeUnwrap()).toEqual({ id: "ab-1" });
    // The token is used up in the booking's own transaction, and the row records the confirmation.
    // The lot is read by the lock on the transaction connection, never again on the pool.
    expect(calls).toEqual([
      "lot-lock:in-tx",
      "limits",
      "claim:in-tx",
      "insert",
      "observed:confirmed",
    ]);
    expect(calls).not.toContain("lot-read:pool-during-lock");
    expect(absenteeBidRepo.insertScheduled).toHaveBeenCalledWith(
      expect.objectContaining({
        maxAmount: "56000.00",
        largeConfirmedAt: new Date("2026-12-21T12:00:00Z"),
      }),
      tx,
    );
  });

  it("fails closed when there is no transaction runner to run the guard in", async () => {
    const { svc, absenteeBidRepo } = setup({ noRunner: true });
    const result = await svc.schedule({ ...base, maxAmount: 3000 });
    expect(result._unsafeUnwrapErr()).toMatchObject({ status: 503 });
    expect(absenteeBidRepo.insertScheduled).not.toHaveBeenCalled();
  });

  it("refuses the same token a second time", async () => {
    const { svc } = setup();
    const asked = (await svc.schedule({ ...base, maxAmount: 56_000 }))._unsafeUnwrapErr();
    const withToken = {
      ...base,
      maxAmount: 56_000,
      largeBidConfirmation: asked.details?.confirmationToken ?? "",
    };
    expect((await svc.schedule(withToken)).isOk()).toBe(true);
    const again = (await svc.schedule(withToken))._unsafeUnwrapErr();
    expect(again).toMatchObject({ status: 409, code: "large_bid_confirmation_invalid" });
  });

  it("refuses a token for another amount", async () => {
    const { svc, absenteeBidRepo } = setup();
    const asked = (await svc.schedule({ ...base, maxAmount: 56_000 }))._unsafeUnwrapErr();
    const result = await svc.schedule({
      ...base,
      maxAmount: 57_000,
      largeBidConfirmation: asked.details?.confirmationToken ?? "",
    });
    expect(result._unsafeUnwrapErr().code).toBe("large_bid_confirmation_invalid");
    expect(absenteeBidRepo.insertScheduled).not.toHaveBeenCalled();
  });

  it("in shadow mode books a large maximum unconfirmed and counts it", async () => {
    const { svc, absenteeBidRepo, observed } = setup({ mode: "shadow" });
    expect((await svc.schedule({ ...base, maxAmount: 56_000 })).isOk()).toBe(true);
    const [booked] = absenteeBidRepo.insertScheduled.mock.calls[0] as unknown as [object];
    expect(booked).not.toHaveProperty("largeConfirmedAt");
    expect(observed).toEqual(["shadow_would_confirm"]);
  });

  it("books an ordinary maximum with no confirmation recorded", async () => {
    const { svc, absenteeBidRepo, claim } = setup();
    expect((await svc.schedule({ ...base, maxAmount: 5_000 })).isOk()).toBe(true);
    expect(claim).not.toHaveBeenCalled();
    const [booked] = absenteeBidRepo.insertScheduled.mock.calls[0] as unknown as [object];
    expect(booked).not.toHaveProperty("largeConfirmedAt");
  });
});

describe("a maximum left on a lot that is already open", () => {
  it("passes the token to the bid pipeline, which checks it", async () => {
    const { svc, placeBid } = setup({ status: "active" });
    await svc.schedule({ ...base, maxAmount: 56_000, largeBidConfirmation: "tok" });
    expect(placeBid).toHaveBeenCalledWith(
      expect.objectContaining({
        amountChannel: "absentee",
        largeBidConfirmation: "tok",
        openingMaximum: true,
      }),
    );
  });
});

describe("replaying a booked maximum when its lot opens", () => {
  it("bids it as a replay: confirmed at booking, only the ceiling is checked again", async () => {
    const { svc, absenteeBidRepo, placeBid } = setup({ status: "active" });
    absenteeBidRepo.listScheduledForLot.mockResolvedValue([
      {
        id: "ab-9",
        userId: "user-9",
        buyerLegalEntityId: "le-9",
        maxAmount: "250000000.00",
        placedAt: new Date("2026-12-01T09:00:00Z"),
      },
    ]);
    await svc.replayScheduledForLot(lotId);
    expect(placeBid).toHaveBeenCalledWith(
      expect.objectContaining({
        placedByUserId: "user-9",
        maxAutoBidAmount: 250_000_000,
        placement: { placedVia: "absentee" },
        absenteeReplay: true,
      }),
    );
  });
});
