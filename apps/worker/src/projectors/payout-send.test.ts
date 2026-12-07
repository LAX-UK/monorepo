import { describe, expect, it, vi } from "vitest";
import { PAYOUT_SEND_PROJECTOR, processPayoutSend } from "./payout-send.js";

function setup(
  rows: Array<{ id: number; aggregateId: string }>,
  feed: { gate?: string; enqueue?: ReturnType<typeof vi.fn> } = {},
) {
  const advanceCursorLiteralName = vi.fn();
  const listLockedForProjector = vi.fn().mockResolvedValue(rows);
  const enqueue = feed.enqueue ?? vi.fn().mockResolvedValue(undefined);
  const tx = { tx: true };
  const runInTransaction = vi.fn(async (fn: (tx: unknown) => Promise<void>) => await fn(tx));
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const ctx = {
    transactionRunner: { runInTransaction },
    projectorStateRepo: { advanceCursorLiteralName },
    domainEventReader: { listLockedForProjector },
    payoutSendFeed: { gate: () => feed.gate ?? "ready", enqueue },
  };
  return {
    ctx: ctx as never,
    log: log as never,
    logs: log,
    enqueue,
    advanceCursorLiteralName,
    listLockedForProjector,
    tx,
  };
}

describe("processPayoutSend", () => {
  it("hands each request to the send queue and moves the cursor in the same transaction", async () => {
    const s = setup([
      { id: 11, aggregateId: "p1" },
      { id: 12, aggregateId: "p2" },
    ]);

    await processPayoutSend({ ctx: s.ctx, log: s.log });

    expect(s.listLockedForProjector).toHaveBeenCalledWith(PAYOUT_SEND_PROJECTOR, 50, s.tx, {
      eventTypes: ["payout.send_requested"],
    });
    expect(s.enqueue.mock.calls.map((call) => call[0])).toEqual([
      { payoutId: "p1", eventId: 11 },
      { payoutId: "p2", eventId: 12 },
    ]);
    expect(s.advanceCursorLiteralName).toHaveBeenCalledWith(PAYOUT_SEND_PROJECTOR, 12, s.tx);
  });

  it("leaves the cursor where it is when the queue cannot be reached, so the requests are read again", async () => {
    const enqueue = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("redis"));
    const s = setup(
      [
        { id: 11, aggregateId: "p1" },
        { id: 12, aggregateId: "p2" },
      ],
      { enqueue },
    );

    await expect(processPayoutSend({ ctx: s.ctx, log: s.log })).rejects.toThrow("redis");

    expect(s.advanceCursorLiteralName).not.toHaveBeenCalled();
  });

  it("reads nothing while the payout switch is on, so requests wait for it to be off", async () => {
    const s = setup([{ id: 11, aggregateId: "p1" }], { gate: "paused" });

    await processPayoutSend({ ctx: s.ctx, log: s.log });

    expect(s.listLockedForProjector).not.toHaveBeenCalled();
    expect(s.advanceCursorLiteralName).not.toHaveBeenCalled();
    expect(s.logs.warn).toHaveBeenCalled();
  });

  it("refuses loudly where Stripe is not connected, and takes nothing", async () => {
    const s = setup([{ id: 11, aggregateId: "p1" }], { gate: "stripe_not_configured" });

    await expect(processPayoutSend({ ctx: s.ctx, log: s.log })).rejects.toThrow(
      "payout_send_stripe_not_configured",
    );

    expect(s.logs.error).toHaveBeenCalled();
    expect(s.listLockedForProjector).not.toHaveBeenCalled();
    expect(s.advanceCursorLiteralName).not.toHaveBeenCalled();
  });

  it("does nothing where the worker has no send", async () => {
    const s = setup([{ id: 11, aggregateId: "p1" }]);
    (s.ctx as { payoutSendFeed?: unknown }).payoutSendFeed = undefined;
    await processPayoutSend({ ctx: s.ctx, log: s.log });
    expect(s.listLockedForProjector).not.toHaveBeenCalled();
  });
});
