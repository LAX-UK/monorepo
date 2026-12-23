import type { WorkerLifecycleExecutor } from "./worker-lifecycle-executor.js";

export type LotLifecycleJobData = { lotId: string };

/** `deferUntil` asks the consumer to put the job back to wait: the lot has not reached its end. */
export type LotLifecycleJobOutcome = { deferUntil?: Date };

export async function processLotLifecycleJob(input: {
  jobName: string;
  lotId: string;
  executor: WorkerLifecycleExecutor;
}): Promise<LotLifecycleJobOutcome> {
  if (input.jobName === "activate") {
    await input.executor.lotLifecycleService.processActivateJob(input.lotId);
    return {};
  }
  if (input.jobName === "end") {
    return input.executor.lotLifecycleService.processEndJob(input.lotId);
  }
  throw new Error(`unknown_lot_lifecycle_job:${input.jobName}`);
}
