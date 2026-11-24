import { ZOHO_CATALOGUE_SYNC_QUEUE_NAME } from "@auction/queues";
import { describe, expect, it, vi } from "vitest";

type Processor = (job: { name: string; data?: unknown }) => Promise<void>;
const captured = vi.hoisted(() => ({
  processor: null as Processor | null,
  workerOptions: null as Record<string, unknown> | null,
  queues: [] as {
    name: string;
    add: ReturnType<typeof vi.fn>;
    removeRepeatable: ReturnType<typeof vi.fn>;
  }[],
}));
vi.mock("bullmq", () => ({
  Queue: class {
    add = vi.fn(async () => ({}));
    removeRepeatable = vi.fn(async () => true);
    close = vi.fn(async () => {});
    constructor(public name: string) {
      captured.queues.push(this);
    }
  },
  Worker: class {
    constructor(_queue: string, processor: Processor, options: Record<string, unknown>) {
      captured.processor = processor;
      captured.workerOptions = options;
    }
    on = vi.fn();
    close = vi.fn(async () => {});
  },
}));

import { ZOHO_CATALOGUE_RECHECK_JOB_NAME } from "../integrations/zoho/catalogue/catalogue-recheck-queue.js";
import {
  ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME,
  ZOHO_CATALOGUE_NIGHTLY_JOB_NAME,
  ZOHO_CATALOGUE_RETENTION_JOB_NAME,
} from "../jobs/zoho-catalogue-sync.job.js";
import { registerWebhookWorker } from "./register-webhook-worker.js";
import { registerZohoCatalogueWorker } from "./register-zoho-catalogue-worker.js";

const deps = () =>
  ({
    bullConnection: { connection: {} },
    heartbeat: vi.fn(async () => {}),
    reportWorkerJobFailure: vi.fn(),
    queueOpts: () => ({}),
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    sentryMonitorSlugs: {},
  }) as never;

function register(
  jobs: {
    runIncrementalCheck: () => Promise<void>;
    runNightlyCheck: () => Promise<void>;
    runRetentionPurge: () => Promise<void>;
    runRecheck?: (input: unknown) => Promise<void>;
  } | null,
) {
  captured.queues.length = 0;
  captured.processor = null;
  registerZohoCatalogueWorker(deps(), jobs ? { runRecheck: vi.fn(async () => {}), ...jobs } : null);
  const queue = captured.queues[0];
  if (!queue) throw new Error("no queue");
  return { queue, process: captured.processor as Processor | null };
}

describe("the Zoho catalogue sync's own queue", () => {
  it("schedules the 15-minute check, the 02:30 nightly pass and the retention purge, one at a time", async () => {
    const jobs = {
      runIncrementalCheck: vi.fn(async () => {}),
      runNightlyCheck: vi.fn(async () => {}),
      runRetentionPurge: vi.fn(async () => {}),
    };
    const { queue, process } = register(jobs);
    expect(queue.name).toBe(ZOHO_CATALOGUE_SYNC_QUEUE_NAME);
    expect(captured.workerOptions).toMatchObject({ concurrency: 1 });
    for (const [name, pattern] of [
      [ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME, "*/15 * * * *"],
      [ZOHO_CATALOGUE_NIGHTLY_JOB_NAME, "30 2 * * *"],
      [ZOHO_CATALOGUE_RETENTION_JOB_NAME, "15 4 * * *"],
    ] as const) {
      expect(queue.add).toHaveBeenCalledWith(
        name,
        {},
        expect.objectContaining({ jobId: name, repeat: { pattern, tz: "Europe/London" } }),
      );
    }
    await process?.({ name: ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME });
    await process?.({ name: ZOHO_CATALOGUE_NIGHTLY_JOB_NAME });
    await process?.({ name: ZOHO_CATALOGUE_RETENTION_JOB_NAME });
    expect(jobs.runIncrementalCheck).toHaveBeenCalledOnce();
    expect(jobs.runNightlyCheck).toHaveBeenCalledOnce();
    expect(jobs.runRetentionPurge).toHaveBeenCalledOnce();
    await expect(process?.({ name: "something-else" })).rejects.toThrow(
      "unknown zoho catalogue job something-else",
    );
  });

  it("runs a queued LAX-side re-check of holds with its data, and refuses one without", async () => {
    const jobs = {
      runIncrementalCheck: vi.fn(async () => {}),
      runNightlyCheck: vi.fn(async () => {}),
      runRetentionPurge: vi.fn(async () => {}),
      runRecheck: vi.fn(async () => {}),
    };
    const { process } = register(jobs);
    await process?.({
      name: ZOHO_CATALOGUE_RECHECK_JOB_NAME,
      data: { waitsFor: ["original_in_register"], scopeRef: "p1" },
    });
    expect(jobs.runRecheck).toHaveBeenCalledWith({
      waitsFor: ["original_in_register"],
      scopeRef: "p1",
    });
    await expect(process?.({ name: ZOHO_CATALOGUE_RECHECK_JOB_NAME, data: {} })).rejects.toThrow(
      "re-check without its data",
    );
  });

  it("schedules nothing when the mode is off and removes repeatables left from before", () => {
    const { queue, process } = register(null);
    expect(process).toBeNull();
    expect(queue.add).not.toHaveBeenCalled();
    for (const name of [
      ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME,
      ZOHO_CATALOGUE_NIGHTLY_JOB_NAME,
      ZOHO_CATALOGUE_RETENTION_JOB_NAME,
    ]) {
      expect(queue.removeRepeatable).toHaveBeenCalledWith(
        name,
        expect.objectContaining({ jobId: name }),
      );
    }
  });

  it("is not on the inbound webhook queue", () => {
    captured.queues.length = 0;
    registerWebhookWorker({ ...(deps() as object), webhookProcessorDeps: {} } as never);
    const webhookQueue = captured.queues[0];
    for (const name of [ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME, ZOHO_CATALOGUE_NIGHTLY_JOB_NAME]) {
      expect(webhookQueue?.add).not.toHaveBeenCalledWith(
        name,
        expect.anything(),
        expect.anything(),
      );
    }
  });
});
