import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BestEffortSalePaddleEnsurer,
  type EnsureSalePaddleInput,
  type ISalePaddleFailureReporter,
} from "./sale-paddle-ensurer.js";

const INPUT: EnsureSalePaddleInput = { userId: "u1", buyerLegalEntityId: "le1", lotId: "lot1" };

function reporter() {
  const failed = vi.fn<ISalePaddleFailureReporter["failed"]>();
  return { failed };
}

describe("BestEffortSalePaddleEnsurer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("passes the bidder to the assigner and records nothing on success", async () => {
    const assign = vi.fn().mockResolvedValue(undefined);
    const report = reporter();

    await new BestEffortSalePaddleEnsurer({ assign }, report, 1000).ensure(INPUT);

    expect(assign).toHaveBeenCalledWith(INPUT);
    expect(report.failed).not.toHaveBeenCalled();
  });

  it("records a failure and returns, so the bid goes ahead", async () => {
    const boom = new Error("deadlock detected");
    const report = reporter();
    const ensurer = new BestEffortSalePaddleEnsurer(
      { assign: vi.fn().mockRejectedValue(boom) },
      report,
      1000,
    );

    await expect(ensurer.ensure(INPUT)).resolves.toBeUndefined();

    expect(report.failed).toHaveBeenCalledOnce();
    expect(report.failed).toHaveBeenCalledWith({ input: INPUT, reason: "error", error: boom });
  });

  it("gives up at the deadline, records one timeout and does not wait for the attempt", async () => {
    let finish: () => void = () => {};
    const slow = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const report = reporter();
    const ensurer = new BestEffortSalePaddleEnsurer({ assign: () => slow }, report, 2500);

    const outcome = ensurer.ensure(INPUT);
    await vi.advanceTimersByTimeAsync(2499);
    expect(report.failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(outcome).resolves.toBeUndefined();

    expect(report.failed).toHaveBeenCalledOnce();
    expect(report.failed.mock.calls[0]?.[0]).toMatchObject({ input: INPUT, reason: "timeout" });
    finish();
  });

  it("records an attempt that fails after its deadline once, as the timeout", async () => {
    let fail: (error: Error) => void = () => {};
    const slow = new Promise<void>((_, reject) => {
      fail = reject;
    });
    const report = reporter();
    const ensurer = new BestEffortSalePaddleEnsurer({ assign: () => slow }, report, 100);

    const outcome = ensurer.ensure(INPUT);
    await vi.advanceTimersByTimeAsync(100);
    await outcome;
    fail(new Error("late failure"));
    await vi.advanceTimersByTimeAsync(0);

    expect(report.failed).toHaveBeenCalledOnce();
    expect(report.failed.mock.calls[0]?.[0]).toMatchObject({ reason: "timeout" });
  });

  it("does not raise when recording the failure itself fails", async () => {
    const ensurer = new BestEffortSalePaddleEnsurer(
      { assign: vi.fn().mockRejectedValue(new Error("x")) },
      {
        failed: () => {
          throw new Error("log sink down");
        },
      },
      1000,
    );

    await expect(ensurer.ensure(INPUT)).resolves.toBeUndefined();
  });
});
