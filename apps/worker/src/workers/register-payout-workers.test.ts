import { PAYOUT_SETTLEMENT_QUEUE_NAME } from "@auction/queues";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Processor = () => Promise<void>;
type FakeQueue = {
  name: string;
  add: ReturnType<typeof vi.fn>;
  removeRepeatable: ReturnType<typeof vi.fn>;
};
const captured = vi.hoisted(() => ({
  processors: {} as Record<string, Processor>,
  queues: [] as FakeQueue[],
  removeRepeatableImpl: null as null | (() => Promise<boolean>),
}));
vi.mock("bullmq", () => ({
  Queue: class {
    add = vi.fn(async () => ({}));
    removeRepeatable = vi.fn(async () => (captured.removeRepeatableImpl ?? (async () => true))());
    close = vi.fn(async () => {});
    constructor(public name: string) {
      captured.queues.push(this);
    }
  },
  Worker: class {
    constructor(queue: string, processor: Processor) {
      captured.processors[queue] = processor;
    }
    on = vi.fn();
    close = vi.fn(async () => {});
  },
}));
const runJob = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../jobs/bulk-payout-settlement.js", () => ({ runBulkPayoutSettlementJob: runJob }));

import { registerPayoutWorkers } from "./register-payout-workers.js";

function register(automatic: boolean, cronSecret: string | null = "x".repeat(32)) {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const deps = {
    env: {
      CRON_INTERNAL_SECRET: cronSecret ?? undefined,
      PAYOUT_AUTOMATIC_SETTLEMENT_ENABLED: automatic,
    },
    log,
    bullConnection: { connection: {} },
    queueOpts: () => ({}),
    sentryMonitorSlugs: {},
    heartbeat: vi.fn(async () => {}),
    financeCronDispatch: { id: "dispatch" },
  } as never;
  registerPayoutWorkers(deps);
  const queue = captured.queues.find((q) => q.name === PAYOUT_SETTLEMENT_QUEUE_NAME);
  return { queue, log };
}

describe("registerPayoutWorkers weekly settlement", () => {
  beforeEach(() => {
    captured.queues.length = 0;
    captured.removeRepeatableImpl = null;
    runJob.mockClear();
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

  it("registers nothing and removes a repeat left from before when it is off", () => {
    const { queue, log } = register(false);
    expect(queue?.add).not.toHaveBeenCalled();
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

  it("schedules nothing without the cron secret", () => {
    const { queue } = register(true, null);
    expect(queue).toBeUndefined();
  });
});
