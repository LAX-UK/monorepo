import { describe, expect, it, vi } from "vitest";

type Processor = (job: { name: string; data?: unknown }) => Promise<void>;
const captured = vi.hoisted(() => ({
  processor: null as Processor | null,
  queues: [] as { add: ReturnType<typeof vi.fn>; removeRepeatable: ReturnType<typeof vi.fn> }[],
}));
vi.mock("bullmq", () => ({
  Queue: class {
    add = vi.fn(async () => ({}));
    removeRepeatable = vi.fn(async () => true);
    close = vi.fn(async () => {});
    constructor() {
      captured.queues.push(this);
    }
  },
  Worker: class {
    constructor(_queue: string, processor: Processor) {
      captured.processor = processor;
    }
    on = vi.fn();
    close = vi.fn(async () => {});
  },
}));

import {
  ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME,
  ZOHO_CATALOGUE_NIGHTLY_JOB_NAME,
} from "../jobs/zoho-catalogue-sync.job.js";
import { registerWebhookWorker } from "./register-webhook-worker.js";

function register(runs?: { incremental: () => Promise<void>; nightly: () => Promise<void> }) {
  captured.queues.length = 0;
  registerWebhookWorker({
    bullConnection: {},
    heartbeat: vi.fn(async () => {}),
    reportWorkerJobFailure: vi.fn(),
    queueOpts: () => ({}),
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    sentryMonitorSlugs: {},
    webhookProcessorDeps: {},
    ...(runs
      ? {
          runZohoCatalogueIncrementalCheck: runs.incremental,
          runZohoCatalogueNightlyCheck: runs.nightly,
        }
      : {}),
  } as never);
  const queue = captured.queues[0];
  if (!queue) throw new Error("no queue");
  return { queue, process: captured.processor as Processor };
}

describe("the Zoho catalogue checks", () => {
  it("schedule every 15 minutes and at 02:30 London, and run their pass, when the mode is on", async () => {
    const incremental = vi.fn(async () => {});
    const nightly = vi.fn(async () => {});
    const { queue, process } = register({ incremental, nightly });
    expect(queue.add).toHaveBeenCalledWith(
      ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME,
      { eventKey: ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME },
      expect.objectContaining({
        jobId: ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME,
        repeat: { pattern: "*/15 * * * *", tz: "Europe/London" },
      }),
    );
    expect(queue.add).toHaveBeenCalledWith(
      ZOHO_CATALOGUE_NIGHTLY_JOB_NAME,
      { eventKey: ZOHO_CATALOGUE_NIGHTLY_JOB_NAME },
      expect.objectContaining({ repeat: { pattern: "30 2 * * *", tz: "Europe/London" } }),
    );
    await process({ name: ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME });
    await process({ name: ZOHO_CATALOGUE_NIGHTLY_JOB_NAME });
    expect(incremental).toHaveBeenCalledOnce();
    expect(nightly).toHaveBeenCalledOnce();
  });

  it("are unscheduled when the mode is off, and fail a job left over from before", async () => {
    const { queue, process } = register();
    for (const name of [ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME, ZOHO_CATALOGUE_NIGHTLY_JOB_NAME]) {
      expect(queue.removeRepeatable).toHaveBeenCalledWith(
        name,
        expect.objectContaining({ jobId: name }),
      );
      expect(queue.add).not.toHaveBeenCalledWith(name, expect.anything(), expect.anything());
    }
    await expect(process({ name: ZOHO_CATALOGUE_NIGHTLY_JOB_NAME })).rejects.toThrow(
      "zoho catalogue nightly check not configured",
    );
  });
});
