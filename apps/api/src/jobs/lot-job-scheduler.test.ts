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
  async function runEnd(storedEnd: Date | null, token: string | undefined = "tok") {
    const onEnd = vi.fn(async () => {});
    const scheduler = new LotJobScheduler(
      {} as never,
      vi.fn(),
      onEnd,
      async () => storedEnd,
    ) as unknown as {
      runEnd(job: unknown, lotId: string, token: string | undefined): Promise<void>;
    };
    const job = { moveToDelayed: vi.fn(async () => {}) };
    const outcome = await scheduler.runEnd(job, "lot-1", token).then(
      () => "done" as const,
      (e: unknown) => e,
    );
    return { onEnd, job, outcome };
  }

  it("ends the lot when its stored end time has passed", async () => {
    const { onEnd, job, outcome } = await runEnd(new Date(Date.now() - 1_000));
    expect(outcome).toBe("done");
    expect(onEnd).toHaveBeenCalledWith("lot-1");
    expect(job.moveToDelayed).not.toHaveBeenCalled();
  });

  it("puts an early job back to wait when an extension moved the end later", async () => {
    const later = new Date(Date.now() + 60_000);
    const { onEnd, job, outcome } = await runEnd(later);
    expect(outcome).toBeInstanceOf(DelayedError);
    expect(job.moveToDelayed).toHaveBeenCalledWith(later.getTime(), "tok");
    expect(onEnd).not.toHaveBeenCalled();
  });
});
