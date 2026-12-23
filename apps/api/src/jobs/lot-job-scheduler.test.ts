import { LOT_LIFECYCLE_QUEUE_NAME } from "@auction/queues";
import { DelayedError } from "bullmq";
import { describe, expect, it, vi } from "vitest";
import { LotJobScheduler } from "./lot-job-scheduler.js";

describe("LotJobScheduler.cancelLotEndJob", () => {
  it("removes only the end job, not activate", async () => {
    const removed: string[] = [];
    const jobs = new Map<string, { remove: () => Promise<void> }>([
      [
        "activate-lot-1",
        {
          remove: vi.fn(async () => {
            removed.push("activate-lot-1");
          }),
        },
      ],
      [
        "end-lot-1",
        {
          remove: vi.fn(async () => {
            removed.push("end-lot-1");
          }),
        },
      ],
    ]);
    const queue = {
      getJob: vi.fn(async (id: string) => jobs.get(id) ?? null),
      add: vi.fn(),
    };
    const scheduler = new LotJobScheduler({} as never, vi.fn(), vi.fn());
    Object.defineProperty(scheduler, "queue", { value: queue });

    await scheduler.cancelLotEndJob("lot-1");

    expect(removed).toEqual(["end-lot-1"]);
  });
});

describe("LotJobScheduler queue name", () => {
  it("uses lot lifecycle queue", () => {
    expect(LOT_LIFECYCLE_QUEUE_NAME).toBeTruthy();
  });
});

describe("LotJobScheduler end job", () => {
  async function runEnd(outcome: { deferUntil?: Date }, token: string | undefined = "tok") {
    const onEnd = vi.fn(async () => outcome);
    const scheduler = new LotJobScheduler({} as never, vi.fn(), onEnd) as unknown as {
      process(job: unknown, token: string | undefined): Promise<void>;
    };
    const job = { name: "end", data: { lotId: "lot-1" }, moveToDelayed: vi.fn(async () => {}) };
    const result = await scheduler.process(job, token).then(
      () => "done" as const,
      (e: unknown) => e,
    );
    return { onEnd, job, result };
  }

  it("completes the job when the lot ended", async () => {
    const { onEnd, job, result } = await runEnd({});
    expect(result).toBe("done");
    expect(onEnd).toHaveBeenCalledWith("lot-1");
    expect(job.moveToDelayed).not.toHaveBeenCalled();
  });

  it("puts the job back to wait when the lot's end moved later", async () => {
    const later = new Date(Date.now() + 60_000);
    const { job, result } = await runEnd({ deferUntil: later });
    expect(result).toBeInstanceOf(DelayedError);
    expect(job.moveToDelayed).toHaveBeenCalledWith(later.getTime(), "tok");
  });
});
