import { describe, expect, it, vi } from "vitest";
import { processLotLifecycleJob } from "./process-lot-lifecycle-job.js";

describe("processLotLifecycleJob", () => {
  const executor = {
    lotLifecycleService: {
      processActivateJob: vi.fn(),
      processEndJob: vi.fn(),
    },
    saleLifecycleService: { reconcileSaleStatuses: vi.fn() },
  };

  it("routes activate jobs", async () => {
    await processLotLifecycleJob({
      jobName: "activate",
      lotId: "lot-1",
      executor: executor as never,
    });
    expect(executor.lotLifecycleService.processActivateJob).toHaveBeenCalledWith("lot-1");
  });

  it("routes end jobs", async () => {
    await processLotLifecycleJob({ jobName: "end", lotId: "lot-2", executor: executor as never });
    expect(executor.lotLifecycleService.processEndJob).toHaveBeenCalledWith("lot-2");
  });

  it("hands an end job's deferral back to the consumer", async () => {
    const deferUntil = new Date("2026-12-01T10:00:00Z");
    executor.lotLifecycleService.processEndJob.mockResolvedValueOnce({ deferUntil });
    const outcome = await processLotLifecycleJob({
      jobName: "end",
      lotId: "lot-2",
      executor: executor as never,
    });
    expect(outcome).toEqual({ deferUntil });
  });

  it("rejects unknown job names", async () => {
    await expect(
      processLotLifecycleJob({ jobName: "nope", lotId: "lot-3", executor: executor as never }),
    ).rejects.toThrow(/unknown_lot_lifecycle_job/);
  });
});
