import { describe, expect, it, vi } from "vitest";
import { PAYOUT_SEND_PROJECTOR, processPayoutSend } from "./payout-send.js";

function setup(rows: Array<{ id: number; aggregateId: string }>, execute = vi.fn()) {
  const advanceCursor = vi.fn();
  const listAfterCursor = vi.fn().mockResolvedValue(rows);
  const log = { info: vi.fn(), error: vi.fn() };
  const ctx = {
    projectorStateRepo: { getCursor: vi.fn().mockResolvedValue(10), advanceCursor },
    domainEventReader: { listAfterCursor },
    payoutSend: { execute },
  };
  return { ctx: ctx as never, log: log as never, advanceCursor, listAfterCursor, execute };
}

describe("processPayoutSend", () => {
  it("sends each payout whose pay was pressed, from its event, and moves on", async () => {
    const execute = vi.fn().mockResolvedValue({ state: "settled" });
    const { ctx, log, advanceCursor, listAfterCursor } = setup(
      [
        { id: 11, aggregateId: "p1" },
        { id: 12, aggregateId: "p2" },
      ],
      execute,
    );

    await processPayoutSend({ ctx, log });

    expect(listAfterCursor).toHaveBeenCalledWith(10, {
      eventTypes: ["payout.send_requested"],
      limit: 20,
    });
    expect(execute.mock.calls.map((call) => call[0])).toEqual(["p1", "p2"]);
    expect(advanceCursor).toHaveBeenCalledWith(PAYOUT_SEND_PROJECTOR, 12);
  });

  it("stops at a payout whose send failed, keeping the cursor behind it so it is tried again", async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce({ state: "settled" })
      .mockRejectedValueOnce(new Error("db down"));
    const { ctx, log, advanceCursor } = setup(
      [
        { id: 11, aggregateId: "p1" },
        { id: 12, aggregateId: "p2" },
        { id: 13, aggregateId: "p3" },
      ],
      execute,
    );

    await processPayoutSend({ ctx, log });

    expect(execute).toHaveBeenCalledTimes(2);
    expect(advanceCursor).toHaveBeenCalledWith(PAYOUT_SEND_PROJECTOR, 11);
  });

  it("does nothing where the worker cannot send", async () => {
    const { ctx, log, advanceCursor, listAfterCursor } = setup([{ id: 11, aggregateId: "p1" }]);
    (ctx as { payoutSend?: unknown }).payoutSend = undefined;
    await processPayoutSend({ ctx, log });
    expect(listAfterCursor).not.toHaveBeenCalled();
    expect(advanceCursor).not.toHaveBeenCalled();
  });
});
