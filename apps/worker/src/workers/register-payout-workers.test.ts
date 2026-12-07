import { LONGEST_TRANSFER_STEP_MS } from "@auction/domain";
import { PAYOUT_SETTLEMENT_QUEUE_NAME } from "@auction/queues";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AutomaticPayoutRunPartlyFailedError,
  AutomaticPayoutRunRefusedError,
  AutomaticPayoutRunSkippedError,
} from "../jobs/automatic-payout-run.js";

type Processor = (job?: { name: string }) => Promise<void>;
type FakeQueue = {
  name: string;
  add: ReturnType<typeof vi.fn>;
  removeRepeatable: ReturnType<typeof vi.fn>;
};
const captured = vi.hoisted(() => ({
  processors: {} as Record<string, Processor>,
  options: {} as Record<string, Record<string, unknown> | undefined>,
  queues: [] as FakeQueue[],
  removeRepeatableImpl: null as null | (() => Promise<boolean>),
}));
vi.mock("bullmq", () => ({
  UnrecoverableError: class extends Error {},
  Queue: class {
    add = vi.fn(async () => ({}));
    removeRepeatable = vi.fn(async () => (captured.removeRepeatableImpl ?? (async () => true))());
    close = vi.fn(async () => {});
    constructor(public name: string) {
      captured.queues.push(this);
    }
  },
  Worker: class {
    constructor(queue: string, processor: Processor, opts?: Record<string, unknown>) {
      captured.processors[queue] = processor;
      captured.options[queue] = opts;
    }
    on = vi.fn();
    close = vi.fn(async () => {});
  },
}));
const runJob = vi.hoisted(() => vi.fn(async (): Promise<unknown> => "completed"));
const recordRun = vi.hoisted(() => vi.fn());
vi.mock("../lib/payout-automatic-run-metrics.js", () => ({
  recordAutomaticPayoutRun: recordRun,
}));
vi.mock("../jobs/bulk-payout-settlement.js", () => ({ runBulkPayoutSettlementJob: runJob }));

import {
  PAYOUT_SEND_JOB_BUDGET_MS,
  PAYOUT_SEND_LOCK_DURATION_MS,
  registerPayoutWorkers,
} from "./register-payout-workers.js";

function register(
  automatic: boolean,
  cronSecret: string | null = "x".repeat(32),
  dispatch: unknown = { id: "dispatch" },
  payoutSendJob?: unknown,
) {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const heartbeat = vi.fn(async () => {});
  const deps = {
    env: {
      CRON_INTERNAL_SECRET: cronSecret ?? undefined,
      PAYOUT_AUTOMATIC_SETTLEMENT_ENABLED: automatic,
    },
    log,
    bullConnection: { connection: {} },
    queueOpts: () => ({}),
    sentryMonitorSlugs: {},
    heartbeat,
    financeCronDispatch: dispatch,
    payoutSendJob,
  } as never;
  registerPayoutWorkers(deps);
  const queue = captured.queues.find((q) => q.name === PAYOUT_SETTLEMENT_QUEUE_NAME);
  const preparation = captured.queues.find((q) => q.name === "payout-preparation");
  return { queue, preparation, log, heartbeat };
}

describe("registerPayoutWorkers weekly settlement", () => {
  beforeEach(() => {
    captured.queues.length = 0;
    captured.removeRepeatableImpl = null;
    runJob.mockClear();
    runJob.mockResolvedValue("completed");
    recordRun.mockClear();
  });

  it("registers the Monday repeat when automatic settlement is on", () => {
    const { queue } = register(true);
    expect(queue?.add).toHaveBeenCalledWith(
      "bulk-payout-settlement",
      {},
      expect.objectContaining({
        jobId: "weekly-bulk-payout-settlement-mon-0900-utc",
        repeat: { pattern: "0 9 * * 1", tz: "UTC" },
      }),
    );
    expect(queue?.removeRepeatable).not.toHaveBeenCalled();
  });

  it("registers the hourly preparation on its own queue whether or not automatic settlement is on", () => {
    for (const automatic of [true, false]) {
      const { queue, preparation } = register(automatic);
      expect(preparation?.add).toHaveBeenCalledWith(
        "payout-preparation",
        {},
        expect.objectContaining({
          jobId: "hourly-payout-preparation",
          repeat: { pattern: "10 * * * *", tz: "UTC" },
        }),
      );
      // Never on the settlement queue, where a worker from before it existed would run the weekly job.
      expect(queue?.add).not.toHaveBeenCalledWith("payout-preparation", {}, expect.anything());
    }
  });

  it("registers no weekly run and removes a repeat left from before when it is off", () => {
    const { queue, log } = register(false);
    expect(queue?.add).not.toHaveBeenCalledWith("bulk-payout-settlement", {}, expect.anything());
    expect(queue?.removeRepeatable).toHaveBeenCalledWith(
      "bulk-payout-settlement",
      { pattern: "0 9 * * 1", tz: "UTC" },
      "weekly-bulk-payout-settlement-mon-0900-utc",
    );
    expect(log.info).toHaveBeenCalledWith(
      "automatic payout settlement is off; payouts are sent from the dashboard",
    );
  });

  it("logs and carries on when the removal fails", async () => {
    captured.removeRepeatableImpl = async () => {
      throw new Error("redis down");
    };
    const { log } = register(false);
    await vi.waitFor(() =>
      expect(log.warn).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.any(Error) }),
        "payout-settlement repeatable not removed",
      ),
    );
  });

  it("hands the setting to the job so a stale queued run is refused", async () => {
    register(false);
    await captured.processors[PAYOUT_SETTLEMENT_QUEUE_NAME]?.();
    expect(runJob).toHaveBeenCalledWith(
      expect.objectContaining({ automaticSettlementEnabled: false }),
    );
  });

  it("counts a completed run and records its heartbeat", async () => {
    const { heartbeat } = register(true);
    await captured.processors[PAYOUT_SETTLEMENT_QUEUE_NAME]?.();
    expect(recordRun).toHaveBeenCalledWith("completed");
    expect(heartbeat).toHaveBeenCalledWith("payout-settlement");
  });

  it("counts a deferred run as healthy", async () => {
    runJob.mockResolvedValue("deferred");
    const { heartbeat } = register(true);
    await captured.processors[PAYOUT_SETTLEMENT_QUEUE_NAME]?.();
    expect(recordRun).toHaveBeenCalledWith("deferred");
    expect(heartbeat).toHaveBeenCalledWith("payout-settlement");
  });

  it("counts a refused run, fails the job and writes no heartbeat", async () => {
    runJob.mockRejectedValue(new AutomaticPayoutRunRefusedError());
    const { heartbeat } = register(false);
    await expect(captured.processors[PAYOUT_SETTLEMENT_QUEUE_NAME]?.()).rejects.toThrow(
      "automatic_payouts_off",
    );
    expect(recordRun).toHaveBeenCalledWith("refused");
    expect(heartbeat).not.toHaveBeenCalledWith("payout-settlement");
  });

  it("counts a partly failed run as not healthy", async () => {
    runJob.mockRejectedValue(new AutomaticPayoutRunPartlyFailedError(2));
    const { heartbeat } = register(true);
    await expect(captured.processors[PAYOUT_SETTLEMENT_QUEUE_NAME]?.()).rejects.toThrow();
    expect(recordRun).toHaveBeenCalledWith("partly_failed");
    expect(heartbeat).not.toHaveBeenCalledWith("payout-settlement");
  });

  it("counts a run that did nothing as skipped, not healthy", async () => {
    runJob.mockRejectedValue(new AutomaticPayoutRunSkippedError("payout_settlement_disabled"));
    const { heartbeat } = register(true);
    await expect(captured.processors[PAYOUT_SETTLEMENT_QUEUE_NAME]?.()).rejects.toThrow();
    expect(recordRun).toHaveBeenCalledWith("skipped");
    expect(heartbeat).not.toHaveBeenCalledWith("payout-settlement");
  });

  it("counts any other failure as failed and rethrows it", async () => {
    runJob.mockRejectedValue(new Error("redis down"));
    const { heartbeat } = register(true);
    await expect(captured.processors[PAYOUT_SETTLEMENT_QUEUE_NAME]?.()).rejects.toThrow(
      "redis down",
    );
    expect(recordRun).toHaveBeenCalledWith("failed");
    expect(heartbeat).not.toHaveBeenCalledWith("payout-settlement");
  });

  it("schedules nothing without the cron secret", () => {
    const { queue } = register(true, null);
    expect(queue).toBeUndefined();
  });

  describe("the hourly preparation job", () => {
    const prepared = (result: unknown) => ({
      handlers: { runPayoutPreparation: vi.fn(async () => result) },
      log: undefined,
    });
    const job = { name: "payout-preparation" };

    it("runs the preparation step, records its own heartbeat, and never the weekly run", async () => {
      const dispatch = prepared({ preparable: true, failed: 0, opened: 1 });
      const { heartbeat, log } = register(false, "x".repeat(32), dispatch);
      await captured.processors["payout-preparation"]?.(job);
      expect(dispatch.handlers.runPayoutPreparation).toHaveBeenCalledOnce();
      expect(heartbeat).toHaveBeenCalledWith("payout-preparation");
      expect(heartbeat).not.toHaveBeenCalledWith("payout-settlement");
      expect(runJob).not.toHaveBeenCalled();
      expect(log.info).toHaveBeenCalledWith(expect.anything(), "payout_preparation_finished");
    });

    it("does not call a pass healthy when a seller failed, so it is tried again next hour", async () => {
      const dispatch = prepared({ preparable: true, failed: 2 });
      const { heartbeat } = register(false, "x".repeat(32), dispatch);
      await expect(captured.processors["payout-preparation"]?.(job)).rejects.toThrow(
        /payout_preparation_failed_for_2_sellers/,
      );
      expect(heartbeat).not.toHaveBeenCalled();
    });

    it("skips, with a warning and no heartbeat, while payout settlement is switched off", async () => {
      const dispatch = prepared({ disabled: true });
      const { heartbeat, log } = register(false, "x".repeat(32), dispatch);
      await captured.processors["payout-preparation"]?.(job);
      expect(log.warn).toHaveBeenCalledWith(expect.stringContaining("switched off"));
      expect(heartbeat).not.toHaveBeenCalled();
    });

    it("waits where the finance cron runs through the API, which has no preparation handler", async () => {
      const { log } = register(false, "x".repeat(32), { handlers: null });
      await captured.processors["payout-preparation"]?.(job);
      expect(log.warn).toHaveBeenCalledWith(expect.stringContaining("runs through the API"));
    });
  });

  describe("the send recovery jobs", () => {
    const recovered = (result: unknown) => ({
      handlers: {
        runPayoutSendSweep: vi.fn(async () => result),
        runPayoutSendReconcile: vi.fn(async () => result),
      },
    });
    const job = { name: "x" };

    it("registers both on queues of their own, every five minutes, never on the settlement queue", () => {
      const { queue } = register(false);
      for (const name of ["payout-send-sweep", "payout-send-reconcile"]) {
        const own = captured.queues.find((q) => q.name === name);
        expect(own?.add).toHaveBeenCalledWith(
          name,
          {},
          expect.objectContaining({ repeat: { pattern: "*/5 * * * *", tz: "UTC" } }),
        );
        expect(queue?.add).not.toHaveBeenCalledWith(name, {}, expect.anything());
      }
    });

    it("runs the sweep and the check with their own heartbeats", async () => {
      const dispatch = recovered({ found: 1, failed: 0 });
      const { heartbeat } = register(false, "x".repeat(32), dispatch);
      await captured.processors["payout-send-sweep"]?.(job);
      await captured.processors["payout-send-reconcile"]?.(job);
      expect(dispatch.handlers.runPayoutSendSweep).toHaveBeenCalledOnce();
      expect(dispatch.handlers.runPayoutSendReconcile).toHaveBeenCalledOnce();
      expect(heartbeat).toHaveBeenCalledWith("payout-send-sweep");
      expect(heartbeat).toHaveBeenCalledWith("payout-send-reconcile");
      expect(runJob).not.toHaveBeenCalled();
    });

    it("does not call a pass healthy when anything failed", async () => {
      const dispatch = recovered({ failed: 1 });
      const { heartbeat } = register(false, "x".repeat(32), dispatch);
      await expect(captured.processors["payout-send-sweep"]?.(job)).rejects.toThrow(
        /payout-send-sweep_failed_for_1_items/,
      );
      expect(heartbeat).not.toHaveBeenCalledWith("payout-send-sweep");
    });

    it("skips, with a warning and no heartbeat, while payout settlement is switched off", async () => {
      const dispatch = recovered({ disabled: true });
      const { heartbeat, log } = register(false, "x".repeat(32), dispatch);
      await captured.processors["payout-send-reconcile"]?.(job);
      expect(log.warn).toHaveBeenCalledWith(expect.stringContaining("switched off"));
      expect(heartbeat).not.toHaveBeenCalledWith("payout-send-reconcile");
    });
  });

  describe("the payout send job", () => {
    const job = { name: "payout-send", data: { payoutId: "p1", eventId: 7 } };

    it("runs one payout's send within its budget, on a queue of its own, with a heartbeat", async () => {
      const run = vi.fn(async () => ({ state: "settled" }));
      const { heartbeat } = register(false, "x".repeat(32), { id: "d" }, { run });
      await captured.processors["payout-send"]?.(job as never);
      expect(run).toHaveBeenCalledWith("p1", PAYOUT_SEND_JOB_BUDGET_MS);
      expect(heartbeat).toHaveBeenCalledWith("payout-send");
      expect(runJob).not.toHaveBeenCalled();
    });

    it("keeps the job's lock longer than its budget plus the longest a transfer step can take", () => {
      register(false, "x".repeat(32), { id: "d" }, { run: vi.fn() });
      expect(PAYOUT_SEND_LOCK_DURATION_MS).toBeGreaterThan(
        PAYOUT_SEND_JOB_BUDGET_MS + LONGEST_TRANSFER_STEP_MS,
      );
      expect(captured.options["payout-send"]).toMatchObject({
        lockDuration: PAYOUT_SEND_LOCK_DURATION_MS,
      });
    });

    it("fails the job, without a heartbeat, when the worker may not send, so it is tried again and shown", async () => {
      const run = vi.fn(async () => {
        throw new Error("payout_send_paused");
      });
      const { heartbeat } = register(false, "x".repeat(32), { id: "d" }, { run });
      await expect(captured.processors["payout-send"]?.(job as never)).rejects.toThrow(
        "payout_send_paused",
      );
      expect(heartbeat).not.toHaveBeenCalledWith("payout-send");
    });

    it("fails loudly on a worker that has no send at all", async () => {
      register(false, "x".repeat(32));
      await expect(captured.processors["payout-send"]?.(job as never)).rejects.toThrow(
        "payout_send_not_available_on_this_worker",
      );
    });
  });
});
