import type { ILegalEntityRepository } from "@auction/persistence/interfaces";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BidError } from "../bid-error.js";
import type { IIdempotencyStore } from "../ports.js";
import { type IBidPlacerForIdempotency, IdempotentBidExecutor } from "./idempotent-bid.executor.js";

describe("IdempotentBidExecutor", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits up to 10s for replay before returning bid_in_flight", async () => {
    const bidPlacer: IBidPlacerForIdempotency = {
      placeBid: vi.fn(),
    };
    const legalEntityRepository: ILegalEntityRepository = {
      findById: vi.fn(),
      ensurePersonalEntity: vi.fn().mockResolvedValue({ id: "le-1" }),
    } as unknown as ILegalEntityRepository;
    const idempotencyStore: IIdempotencyStore = {
      get: vi.fn().mockResolvedValue(null),
      tryClaim: vi.fn().mockResolvedValue(false),
      setWithExpiry: vi.fn(),
      delete: vi.fn(),
    };

    const executor = new IdempotentBidExecutor(bidPlacer, legalEntityRepository, idempotencyStore);
    const promise = executor.placeBidWithIdempotency({
      placedByUserId: "u1",
      lotId: "lot-1",
      amount: 100,
      idempotencyKey: "k1",
    });

    await vi.advanceTimersByTimeAsync(10_000);

    const result = await promise;
    expect(result.type).toBe("err");
    if (result.type === "err") {
      expect(result.error).toBeInstanceOf(BidError);
      expect(result.error.code).toBe("bid_in_flight");
    }
    expect(idempotencyStore.get).toHaveBeenCalled();
  });

  it("passes the confirmation token and channel on to the placement", async () => {
    const placeBid = vi.fn().mockResolvedValue({ isErr: () => false, value: { id: "bid-1" } });
    const executor = new IdempotentBidExecutor(
      { placeBid } as unknown as IBidPlacerForIdempotency,
      { ensurePersonalEntity: vi.fn() } as unknown as ILegalEntityRepository,
      null,
    );
    await executor.placeBidWithIdempotency({
      placedByUserId: "u1",
      buyerLegalEntityId: "le-1",
      lotId: "lot-1",
      amount: 56_000,
      largeBidConfirmation: "tok",
      amountChannel: "auto_bid",
      placedVia: "telephone",
      clerkUserId: "clerk-1",
    });
    expect(placeBid).toHaveBeenCalledWith(
      expect.objectContaining({
        largeBidConfirmation: "tok",
        amountChannel: "auto_bid",
        placement: { placedVia: "telephone", clerkUserId: "clerk-1" },
      }),
    );
  });

  it("sends neither when the request carries none", async () => {
    const placeBid = vi.fn().mockResolvedValue({ isErr: () => false, value: { id: "bid-1" } });
    const executor = new IdempotentBidExecutor(
      { placeBid } as unknown as IBidPlacerForIdempotency,
      { ensurePersonalEntity: vi.fn() } as unknown as ILegalEntityRepository,
      null,
    );
    await executor.placeBidWithIdempotency({
      placedByUserId: "u1",
      buyerLegalEntityId: "le-1",
      lotId: "lot-1",
      amount: 100,
    });
    const sent = placeBid.mock.calls[0]?.[0] ?? {};
    expect(sent).not.toHaveProperty("largeBidConfirmation");
    expect(sent).not.toHaveProperty("amountChannel");
  });
});
