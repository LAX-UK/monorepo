import {
  PAYOUT_PREPARATION_QUEUE_NAME,
  PAYOUT_SEND_QUEUE_NAME,
  PAYOUT_SEND_RECONCILE_QUEUE_NAME,
  PAYOUT_SEND_SWEEP_QUEUE_NAME,
  PAYOUT_SETTLEMENT_QUEUE_NAME,
  PAYOUT_STATEMENTS_QUEUE_NAME,
} from "@auction/queues";
import { Queue, Worker } from "bullmq";
import { outcomeOfRunError } from "../jobs/automatic-payout-run.js";
import { runBulkPayoutSettlementJob } from "../jobs/bulk-payout-settlement.js";
import {
  type GeneratePayoutStatementJobData,
  generatePayoutStatementJob,
} from "../jobs/generate-payout-statement.js";
import { recordAutomaticPayoutRun } from "../lib/payout-automatic-run-metrics.js";
import { withSentryCronMonitor } from "../lib/sentry-cron.js";
import type { DlqHandlerEntry, WorkerBootstrapDeps, WorkerErrorHandlerEntry } from "./types.js";
import { closeAll } from "./worker-utils.js";

/** BullMQ `repeat.pattern` uses cron-parser; Monday 09:00 UTC. */
const BULK_PAYOUT_SETTLEMENT_CRON_PATTERN = "0 9 * * 1";
const BULK_PAYOUT_SETTLEMENT_JOB_NAME = "bulk-payout-settlement";
const BULK_PAYOUT_SETTLEMENT_JOB_ID = "weekly-bulk-payout-settlement-mon-0900-utc";

/** Every hour, at ten past: adds what has cleared to each seller's open payout. Sends nothing. */
const PAYOUT_PREPARATION_CRON_PATTERN = "10 * * * *";
const PAYOUT_PREPARATION_JOB_NAME = "payout-preparation";
const PAYOUT_PREPARATION_JOB_ID = "hourly-payout-preparation";

/**
 * How long one payout's send may run before it stops between two lines (never in the middle of a
 * Stripe call) and leaves the rest to the sweep or the next request. The lock on the job outlasts
 * the budget plus the longest a single transfer step can take, so a send in progress is never taken
 * for a stalled one and run twice at once.
 */
export const PAYOUT_SEND_JOB_BUDGET_MS = 4 * 60_000;
export const PAYOUT_SEND_LOCK_DURATION_MS = 10 * 60_000;
const PAYOUT_SEND_CONCURRENCY = 2;

export type PayoutSendJobData = { payoutId: string; eventId: number };

/** Every five minutes: finishes a payout whose send stopped, and settles unanswered transfers. */
const PAYOUT_SEND_RECOVERY_CRON_PATTERN = "*/5 * * * *";
const PAYOUT_SEND_SWEEP_JOB_NAME = "payout-send-sweep";
const PAYOUT_SEND_SWEEP_JOB_ID = "every-5-minutes-payout-send-sweep";
const PAYOUT_SEND_RECONCILE_JOB_NAME = "payout-send-reconcile";
const PAYOUT_SEND_RECONCILE_JOB_ID = "every-5-minutes-payout-send-reconcile";

function nextBulkPayoutSettlementRunUtc(from = new Date()): Date {
  const hourUtc = 9;
  const targetDow = 1; // Monday
  const candidate = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), hourUtc, 0, 0, 0),
  );
  let addDays = (targetDow - candidate.getUTCDay() + 7) % 7;
  if (addDays === 0 && from.getTime() >= candidate.getTime()) {
    addDays = 7;
  }
  candidate.setUTCDate(candidate.getUTCDate() + addDays);
  return candidate;
}

type PayoutStatementJobData = GeneratePayoutStatementJobData;

/**
 * One pass of the hourly preparation step, with its own cron check-in and heartbeat. Left to the
 * worker: where the finance cron runs through the API there is no handler here and it waits.
 */
async function runPayoutPreparationJob(deps: WorkerBootstrapDeps): Promise<void> {
  const { log, heartbeat, sentryMonitorSlugs, financeCronDispatch } = deps;
  const handlers = financeCronDispatch.handlers;
  if (!handlers) {
    log.warn("payout_preparation_skipped: the finance cron runs through the API");
    return;
  }
  await withSentryCronMonitor("payout-preparation", sentryMonitorSlugs, async () => {
    const result = (await handlers.runPayoutPreparation()) as
      | { disabled: true }
      | { preparable: boolean; failed: number };
    if ("disabled" in result) {
      log.warn("payout_preparation_skipped: payout settlement is switched off");
      return;
    }
    log.info({ result }, "payout_preparation_finished");
    // A pass where a seller's preparation failed is not healthy: it is tried again next hour.
    if (result.failed > 0)
      throw new Error(`payout_preparation_failed_for_${result.failed}_sellers`);
    await heartbeat("payout-preparation");
  });
}

/**
 * One pass of a send-recovery step, with its own cron check-in and heartbeat. Both steps only finish
 * sends already begun: every transfer they cause goes through the send service, which looks at what
 * Stripe holds before it creates anything. A pass where anything failed is not healthy and is tried
 * again in five minutes.
 */
async function runPayoutSendRecoveryJob(
  deps: WorkerBootstrapDeps,
  step: "runPayoutSendSweep" | "runPayoutSendReconcile",
  name: string,
): Promise<void> {
  const { log, heartbeat, sentryMonitorSlugs, financeCronDispatch } = deps;
  const handlers = financeCronDispatch.handlers;
  if (!handlers) {
    log.warn(`${name}_skipped: the finance cron runs through the API`);
    return;
  }
  await withSentryCronMonitor(name, sentryMonitorSlugs, async () => {
    const result = (await handlers[step]()) as { disabled: true } | { failed: number };
    if ("disabled" in result) {
      log.warn(`${name}_skipped: payout settlement is switched off`);
      return;
    }
    log.info({ result }, `${name}_finished`);
    if (result.failed > 0) throw new Error(`${name}_failed_for_${result.failed}_items`);
    await heartbeat(name);
  });
}

/**
 * One payout's send. A job that fails (the switch is on, Stripe is not connected, the database is
 * down) is tried again after a wait and then shown in Failed jobs; it never holds up another payout's
 * job, and the sweep goes on queuing the send until it can finish.
 */
async function runPayoutSendJob(deps: WorkerBootstrapDeps, data: PayoutSendJobData): Promise<void> {
  const { log, heartbeat, payoutSendJob } = deps;
  if (!payoutSendJob) throw new Error("payout_send_not_available_on_this_worker");
  const result = await payoutSendJob.run(data.payoutId, PAYOUT_SEND_JOB_BUDGET_MS);
  log.info({ payoutId: data.payoutId, eventId: data.eventId, result }, "payout_send_finished");
  await heartbeat("payout-send");
}

export type PayoutWorkersHandle = {
  errorHandlers: WorkerErrorHandlerEntry[];
  dlqHandlers: DlqHandlerEntry[];
  close: () => Promise<void>;
};

export function registerPayoutWorkers(deps: WorkerBootstrapDeps): PayoutWorkersHandle {
  const {
    env,
    log,
    bullConnection,
    queueOpts,
    uploadStorage,
    payoutStatementRepo,
    sentryMonitorSlugs,
    heartbeat,
  } = deps;

  const payoutStatementQueue = new Queue<PayoutStatementJobData>(
    PAYOUT_STATEMENTS_QUEUE_NAME,
    queueOpts(PAYOUT_STATEMENTS_QUEUE_NAME),
  );
  const payoutStatementWorker = new Worker<PayoutStatementJobData>(
    PAYOUT_STATEMENTS_QUEUE_NAME,
    async (job) => {
      await generatePayoutStatementJob({
        payoutStatementRepo,
        storage: uploadStorage,
        env,
        log,
        job,
      });
      await heartbeat("payout-statements");
    },
    {
      ...bullConnection,
      concurrency: 2,
      limiter: { max: 20, duration: 1000 },
    },
  );
  payoutStatementWorker.on("completed", () => void heartbeat("payout-statements"));

  let payoutSettlementQueue: Queue | undefined;
  let payoutSettlementWorker: Worker | undefined;
  if (env.CRON_INTERNAL_SECRET) {
    payoutSettlementQueue = new Queue(
      PAYOUT_SETTLEMENT_QUEUE_NAME,
      queueOpts(PAYOUT_SETTLEMENT_QUEUE_NAME),
    );
    payoutSettlementWorker = new Worker(
      PAYOUT_SETTLEMENT_QUEUE_NAME,
      async () => {
        // A run that is refused or fails throws out of the monitor, so Sentry gets an error
        // check-in and the heartbeat is not written: it is never reported healthy.
        await withSentryCronMonitor("payout-settlement", sentryMonitorSlugs, async () => {
          try {
            const outcome = await runBulkPayoutSettlementJob({
              financeCron: deps.financeCronDispatch,
              automaticSettlementEnabled: env.PAYOUT_AUTOMATIC_SETTLEMENT_ENABLED,
            });
            recordAutomaticPayoutRun(outcome);
          } catch (error) {
            recordAutomaticPayoutRun(outcomeOfRunError(error));
            throw error;
          }
          await heartbeat("payout-settlement");
        });
      },
      bullConnection,
    );
    payoutSettlementWorker.on("completed", () => void heartbeat("payout-settlement"));
    if (env.PAYOUT_AUTOMATIC_SETTLEMENT_ENABLED) {
      void payoutSettlementQueue.add(
        BULK_PAYOUT_SETTLEMENT_JOB_NAME,
        {},
        {
          jobId: BULK_PAYOUT_SETTLEMENT_JOB_ID,
          repeat: { pattern: BULK_PAYOUT_SETTLEMENT_CRON_PATTERN, tz: "UTC" },
          removeOnComplete: 50,
        },
      );
      const nextAt = nextBulkPayoutSettlementRunUtc();
      log.info(
        {
          repeatPattern: BULK_PAYOUT_SETTLEMENT_CRON_PATTERN,
          tz: "UTC",
          nextRunAtUtc: nextAt.toISOString(),
        },
        `payout-settlement repeat registered; next run at [${nextAt.toISOString()}] (Monday 09:00 UTC)`,
      );
    } else {
      // A repeatable outlives the setting that created it, so it is cleared when the setting is off.
      void payoutSettlementQueue
        .removeRepeatable(
          BULK_PAYOUT_SETTLEMENT_JOB_NAME,
          { pattern: BULK_PAYOUT_SETTLEMENT_CRON_PATTERN, tz: "UTC" },
          BULK_PAYOUT_SETTLEMENT_JOB_ID,
        )
        .catch((error: unknown) => log.warn({ error }, "payout-settlement repeatable not removed"));
      log.info("automatic payout settlement is off; payouts are sent from the dashboard");
    }
  }

  // Preparation runs whether or not automatic payouts are on: it only adds what has cleared to the
  // open payout, and does nothing while the clearing settings are unset. Its own queue, so a worker
  // from before it existed never takes its jobs for the weekly run.
  const payoutPreparationQueue = new Queue(
    PAYOUT_PREPARATION_QUEUE_NAME,
    queueOpts(PAYOUT_PREPARATION_QUEUE_NAME),
  );
  const payoutPreparationWorker = new Worker(
    PAYOUT_PREPARATION_QUEUE_NAME,
    async () => {
      await runPayoutPreparationJob(deps);
    },
    bullConnection,
  );
  void payoutPreparationQueue.add(
    PAYOUT_PREPARATION_JOB_NAME,
    {},
    {
      jobId: PAYOUT_PREPARATION_JOB_ID,
      repeat: { pattern: PAYOUT_PREPARATION_CRON_PATTERN, tz: "UTC" },
      removeOnComplete: 24,
    },
  );

  // One job for each press, on a queue of its own, fed from the outbox by the `payout_send` projector.
  const payoutSendWorker = new Worker<PayoutSendJobData>(
    PAYOUT_SEND_QUEUE_NAME,
    async (job) => {
      await runPayoutSendJob(deps, job.data);
    },
    {
      ...bullConnection,
      concurrency: PAYOUT_SEND_CONCURRENCY,
      lockDuration: PAYOUT_SEND_LOCK_DURATION_MS,
    },
  );

  // Their own queues, never the settlement queue: a worker from before them must not take their
  // jobs for the weekly run.
  const payoutSendSweepQueue = new Queue(
    PAYOUT_SEND_SWEEP_QUEUE_NAME,
    queueOpts(PAYOUT_SEND_SWEEP_QUEUE_NAME),
  );
  const payoutSendSweepWorker = new Worker(
    PAYOUT_SEND_SWEEP_QUEUE_NAME,
    async () => {
      await runPayoutSendRecoveryJob(deps, "runPayoutSendSweep", PAYOUT_SEND_SWEEP_JOB_NAME);
    },
    bullConnection,
  );
  void payoutSendSweepQueue.add(
    PAYOUT_SEND_SWEEP_JOB_NAME,
    {},
    {
      jobId: PAYOUT_SEND_SWEEP_JOB_ID,
      repeat: { pattern: PAYOUT_SEND_RECOVERY_CRON_PATTERN, tz: "UTC" },
      removeOnComplete: 24,
    },
  );
  const payoutSendReconcileQueue = new Queue(
    PAYOUT_SEND_RECONCILE_QUEUE_NAME,
    queueOpts(PAYOUT_SEND_RECONCILE_QUEUE_NAME),
  );
  const payoutSendReconcileWorker = new Worker(
    PAYOUT_SEND_RECONCILE_QUEUE_NAME,
    async () => {
      await runPayoutSendRecoveryJob(
        deps,
        "runPayoutSendReconcile",
        PAYOUT_SEND_RECONCILE_JOB_NAME,
      );
    },
    bullConnection,
  );
  void payoutSendReconcileQueue.add(
    PAYOUT_SEND_RECONCILE_JOB_NAME,
    {},
    {
      jobId: PAYOUT_SEND_RECONCILE_JOB_ID,
      repeat: { pattern: PAYOUT_SEND_RECOVERY_CRON_PATTERN, tz: "UTC" },
      removeOnComplete: 24,
    },
  );

  const errorHandlers: WorkerErrorHandlerEntry[] = [
    { worker: payoutPreparationWorker, queue: PAYOUT_PREPARATION_QUEUE_NAME },
    { worker: payoutSendWorker, queue: PAYOUT_SEND_QUEUE_NAME },
    { worker: payoutSendSweepWorker, queue: PAYOUT_SEND_SWEEP_QUEUE_NAME },
    { worker: payoutSendReconcileWorker, queue: PAYOUT_SEND_RECONCILE_QUEUE_NAME },
    { worker: payoutStatementWorker, queue: PAYOUT_STATEMENTS_QUEUE_NAME },
    ...(payoutSettlementWorker
      ? [{ worker: payoutSettlementWorker, queue: PAYOUT_SETTLEMENT_QUEUE_NAME }]
      : []),
  ];

  const dlqHandlers: DlqHandlerEntry[] = [
    { name: PAYOUT_PREPARATION_QUEUE_NAME, worker: payoutPreparationWorker },
    { name: PAYOUT_SEND_QUEUE_NAME, worker: payoutSendWorker },
    { name: PAYOUT_SEND_SWEEP_QUEUE_NAME, worker: payoutSendSweepWorker },
    { name: PAYOUT_SEND_RECONCILE_QUEUE_NAME, worker: payoutSendReconcileWorker },
    { name: PAYOUT_STATEMENTS_QUEUE_NAME, worker: payoutStatementWorker },
    ...(payoutSettlementWorker
      ? [{ name: PAYOUT_SETTLEMENT_QUEUE_NAME, worker: payoutSettlementWorker }]
      : []),
  ];

  const closables = [
    payoutPreparationWorker,
    payoutPreparationQueue,
    payoutSendWorker,
    payoutSendSweepWorker,
    payoutSendSweepQueue,
    payoutSendReconcileWorker,
    payoutSendReconcileQueue,
    payoutStatementWorker,
    payoutStatementQueue,
    ...(payoutSettlementWorker ? [payoutSettlementWorker] : []),
    ...(payoutSettlementQueue ? [payoutSettlementQueue] : []),
  ];

  return {
    errorHandlers,
    dlqHandlers,
    close: () => closeAll(closables),
  };
}
