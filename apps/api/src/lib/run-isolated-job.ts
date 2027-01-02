/** One job's part of a cron tick that runs several: its own result, or the fact that it failed. */
export type IsolatedJobRun<T> = ({ status: "completed" } & T) | { status: "failed" };

/**
 * Runs one job of a shared tick so that its failure is logged here and never stops the others.
 * The error stays in the log: the answer says only that the job failed.
 */
export async function runIsolatedJob<T extends object>(
  name: string,
  run: () => Promise<T>,
): Promise<IsolatedJobRun<T>> {
  try {
    return { status: "completed", ...(await run()) };
  } catch (err) {
    console.error(`[internal-cron] ${name} failed`, { error: err });
    return { status: "failed" };
  }
}
