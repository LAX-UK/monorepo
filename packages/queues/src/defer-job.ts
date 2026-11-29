import { DelayedError, type Job } from "bullmq";

/**
 * Puts the job being processed back to wait until `until`, instead of completing it. A consumer
 * calls this when the work is not due yet; BullMQ then runs the job again at that time. It must
 * be called from inside the processor, with the token the worker handed it, and does not return.
 */
export async function deferJobUntil(
  job: Pick<Job, "moveToDelayed">,
  token: string | undefined,
  until: Date,
): Promise<never> {
  if (!token) throw new Error("defer_job_token_missing");
  await job.moveToDelayed(until.getTime(), token);
  throw new DelayedError();
}
