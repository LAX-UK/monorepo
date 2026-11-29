import { LOT_LIFECYCLE_QUEUE_NAME, createBullQueueOptions, deferJobUntil } from "@auction/queues";
import { type ConnectionOptions, type Job, Queue, Worker } from "bullmq";
import type { ILotJobScheduler } from "../services/interfaces/job-scheduler.js";

export type LotJobData = { lotId: string };

/** BullMQ custom job ids must not contain `:`. */
function lotLifecycleJobId(kind: "activate" | "end", lotId: string): string {
  return `${kind}-${lotId}`;
}

export class LotJobScheduler implements ILotJobScheduler {
  readonly queue: Queue<LotJobData>;

  constructor(
    private readonly connection: ConnectionOptions,
    private readonly onActivate: (lotId: string) => Promise<void>,
    /** `deferUntil` when the lot has not reached its end: the job is put back to wait for it. */
    private readonly onEnd: (lotId: string) => Promise<{ deferUntil?: Date }>,
  ) {
    this.queue = new Queue<LotJobData>(
      LOT_LIFECYCLE_QUEUE_NAME,
      createBullQueueOptions(LOT_LIFECYCLE_QUEUE_NAME, { connection }),
    );
  }

  createWorker(): Worker<LotJobData> {
    return new Worker<LotJobData>(
      LOT_LIFECYCLE_QUEUE_NAME,
      (job: Job<LotJobData>, token?: string) => this.process(job, token),
      createBullQueueOptions(LOT_LIFECYCLE_QUEUE_NAME, { connection: this.connection }),
    );
  }

  private async process(job: Job<LotJobData>, token: string | undefined): Promise<void> {
    const id = job.data.lotId;
    if (job.name === "activate") await this.onActivate(id);
    if (job.name === "end") {
      const { deferUntil } = await this.onEnd(id);
      if (deferUntil) await deferJobUntil(job, token, deferUntil);
    }
  }

  async scheduleLot(lotId: string, startTime: Date, endTime: Date): Promise<void> {
    const now = Date.now();
    const activateDelay = Math.max(0, startTime.getTime() - now);
    const endDelay = Math.max(0, endTime.getTime() - now);
    await this.queue.add(
      "activate",
      { lotId },
      {
        delay: activateDelay,
        jobId: lotLifecycleJobId("activate", lotId),
        removeOnComplete: 500,
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
      },
    );
    await this.queue.add(
      "end",
      { lotId },
      {
        delay: endDelay,
        jobId: lotLifecycleJobId("end", lotId),
        removeOnComplete: 500,
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
      },
    );
  }

  async rescheduleEnd(lotId: string, endTime: Date): Promise<void> {
    const existing = await this.queue.getJob(lotLifecycleJobId("end", lotId));
    if (existing) await existing.remove();
    const delay = Math.max(0, endTime.getTime() - Date.now());
    await this.queue.add(
      "end",
      { lotId },
      {
        delay,
        jobId: lotLifecycleJobId("end", lotId),
        removeOnComplete: 500,
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
      },
    );
  }

  async cancelLotJobs(lotId: string): Promise<void> {
    for (const jid of [lotLifecycleJobId("activate", lotId), lotLifecycleJobId("end", lotId)]) {
      const j = await this.queue.getJob(jid);
      if (j) await j.remove();
    }
  }

  async cancelLotEndJob(lotId: string): Promise<void> {
    const j = await this.queue.getJob(lotLifecycleJobId("end", lotId));
    if (j) await j.remove();
  }
}
