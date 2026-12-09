import { SALEROOM_SESSION_OPEN_SWEEP_QUEUE_NAME } from "@auction/queues";
import { Queue, Worker } from "bullmq";
import {
  type SalePastPlannedEndSweepResult,
  runSalePastPlannedEndSweepJob,
} from "../jobs/sale-past-planned-end-sweep.js";
import {
  type SaleroomSessionOpenSweepResult,
  runSaleroomSessionOpenSweepJob,
} from "../jobs/saleroom-session-open-sweep.js";
import { withSentryCronMonitor } from "../lib/sentry-cron.js";
import type { WorkerBootstrapDeps, WorkerErrorHandlerEntry } from "./types.js";
import { closeAll } from "./worker-utils.js";

export type SaleroomWorkersHandle = {
  errorHandlers: WorkerErrorHandlerEntry[];
  close: () => Promise<void>;
};

export type SaleroomWorkersOptions = Pick<
  Parameters<typeof runSaleroomSessionOpenSweepJob>[0],
  "reader" | "alerts"
> & {
  salePastPlannedEndReader: Parameters<typeof runSalePastPlannedEndSweepJob>[0]["reader"];
  salePastPlannedEndAlerts: Parameters<typeof runSalePastPlannedEndSweepJob>[0]["alerts"];
};

/** Every 15 minutes: a session left open is found within a quarter of an hour of the 2 hours. */
const SWEEP_EVERY_MS = 15 * 60 * 1000;

/** Saleroom upkeep (see `runSaleroomSessionOpenSweepJob`). */
export function registerSaleroomWorkers(
  deps: WorkerBootstrapDeps,
  options: SaleroomWorkersOptions,
): SaleroomWorkersHandle {
  const { log, bullConnection, sentryMonitorSlugs, heartbeat, reportWorkerJobFailure } = deps;

  const queue = new Queue(SALEROOM_SESSION_OPEN_SWEEP_QUEUE_NAME, bullConnection);
  const worker = new Worker(
    SALEROOM_SESSION_OPEN_SWEEP_QUEUE_NAME,
    async () => {
      await withSentryCronMonitor(
        SALEROOM_SESSION_OPEN_SWEEP_QUEUE_NAME,
        sentryMonitorSlugs,
        async () => {
          const { reader, alerts } = options;
          const left: SaleroomSessionOpenSweepResult = await runSaleroomSessionOpenSweepJob({
            reader,
            alerts,
            log,
          });
          const overrun: SalePastPlannedEndSweepResult = await runSalePastPlannedEndSweepJob({
            reader: options.salePastPlannedEndReader,
            alerts: options.salePastPlannedEndAlerts,
            log,
          });
          // Report to Sentry and Failed jobs by failing the job, after every alert has been tried.
          const failed = left.failed + overrun.failed;
          if (failed > 0) {
            throw new Error(`saleroom sweeps: ${failed} alert(s) failed`);
          }
          await heartbeat(SALEROOM_SESSION_OPEN_SWEEP_QUEUE_NAME);
        },
      );
    },
    bullConnection,
  );
  worker.on("failed", (job, err) => {
    reportWorkerJobFailure(SALEROOM_SESSION_OPEN_SWEEP_QUEUE_NAME, job, err);
  });
  void queue.add(
    SALEROOM_SESSION_OPEN_SWEEP_QUEUE_NAME,
    {},
    {
      jobId: "quarter-hourly-saleroom-session-open-sweep",
      repeat: { every: SWEEP_EVERY_MS },
      removeOnComplete: 50,
    },
  );
  log.info("saleroom-session-open-sweep repeat registered (every 15 minutes)");

  return {
    errorHandlers: [{ worker, queue: SALEROOM_SESSION_OPEN_SWEEP_QUEUE_NAME }],
    close: () => closeAll([worker, queue]),
  };
}
