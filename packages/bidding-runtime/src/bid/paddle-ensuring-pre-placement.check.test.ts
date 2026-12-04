import { err, ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { BidError } from "../bid-error.js";
import { PaddleEnsuringPrePlacementCheck } from "./paddle-ensuring-pre-placement.check.js";
import { BestEffortSalePaddleEnsurer } from "./sale-paddle-ensurer.js";

const input = {
  placedByUserId: "bidder-1",
  buyerLegalEntityId: "le-1",
  lotId: "lot-1",
  amount: 100,
};

const noReport = { failed: vi.fn() };

describe("PaddleEnsuringPrePlacementCheck", () => {
  it("gives the bidder their paddle once the placement checks pass", async () => {
    const ensure = vi.fn().mockResolvedValue(undefined);
    const check = new PaddleEnsuringPrePlacementCheck(
      { validate: async () => ok(undefined) },
      { ensure },
    );

    const result = await check.validate(input);

    expect(result.isOk()).toBe(true);
    expect(ensure).toHaveBeenCalledWith({
      userId: "bidder-1",
      buyerLegalEntityId: "le-1",
      lotId: "lot-1",
      saleId: null,
    });
  });

  it("gives the paddle to the bidder a clerk bids for, not the clerk", async () => {
    const ensure = vi.fn().mockResolvedValue(undefined);
    const check = new PaddleEnsuringPrePlacementCheck(
      { validate: async () => ok(undefined) },
      { ensure },
    );

    await check.validate({
      ...input,
      placement: { placedVia: "saleroom", saleId: "sale-9", paddleNumber: 147 },
    } as never);

    expect(ensure).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "bidder-1", saleId: "sale-9" }),
    );
  });

  it("gives no paddle to a bid the checks refuse, and passes the refusal on", async () => {
    const ensure = vi.fn();
    const refusal = new BidError("Lot is not accepting bids", 400);
    const check = new PaddleEnsuringPrePlacementCheck(
      { validate: async () => err(refusal) },
      { ensure },
    );

    const result = await check.validate(input);

    expect(result.isErr() && result.error).toBe(refusal);
    expect(ensure).not.toHaveBeenCalled();
  });

  it("still lets the bid through when the paddle cannot be given", async () => {
    const report = { failed: vi.fn() };
    const check = new PaddleEnsuringPrePlacementCheck(
      { validate: async () => ok(undefined) },
      new BestEffortSalePaddleEnsurer(
        { assign: vi.fn().mockRejectedValue(new Error("lock wait timeout")) },
        report,
        1000,
      ),
    );

    const result = await check.validate(input);

    expect(result.isOk()).toBe(true);
    expect(report.failed).toHaveBeenCalledOnce();
  });

  it("does not hold the bid past the deadline when the paddle is slow", async () => {
    vi.useFakeTimers();
    try {
      const check = new PaddleEnsuringPrePlacementCheck(
        { validate: async () => ok(undefined) },
        new BestEffortSalePaddleEnsurer({ assign: () => new Promise(() => {}) }, noReport, 500),
      );

      const pending = check.validate(input);
      await vi.advanceTimersByTimeAsync(500);

      expect((await pending).isOk()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
