import { ReplayUnavailableError } from "@auction/lot-lifecycle-app";
import type pino from "pino";
import type { WorkerEnv } from "../env.js";
import { TransientCronError, postInternalCronJob } from "../jobs/post-internal-cron-job.js";

/**
 * The replay runs inside the lifecycle tick, so one request may not hold it for long and is not
 * repeated here: the next tick offers the lot to the replay again.
 */
const REPLAY_REQUEST_TIMEOUT_MS = 10_000;

const isTimeout = (error: unknown) => error instanceof Error && error.message.endsWith(":timeout");

/** Timeouts, gateway errors and refused connections mean the API cannot take replays right now. */
async function postReplay(opts: Parameters<typeof postInternalCronJob>[0]): Promise<void> {
  try {
    await postInternalCronJob(opts);
  } catch (error) {
    if (error instanceof TransientCronError || isTimeout(error)) {
      throw new ReplayUnavailableError("absentee replay unavailable", { cause: error });
    }
    throw error;
  }
}

export type WorkerAbsenteeReplayPort = {
  replayScheduledForLot: (lotId: string) => Promise<void>;
};

/** Named API rollback adapter (explicit; not secret-driven silent null). */
export function createApiRollbackAbsenteeReplayPort(input: {
  apiBaseUrl: string;
  cronSecret: string;
  log: pino.Logger;
}): WorkerAbsenteeReplayPort | null {
  if (!input.cronSecret.trim() || !input.apiBaseUrl.trim()) {
    return null;
  }
  return {
    replayScheduledForLot: async (lotId) => {
      await postReplay({
        apiBaseUrl: input.apiBaseUrl,
        cronSecret: input.cronSecret,
        path: "replay-absentee-for-lot",
        body: { lotId },
        log: input.log,
        timeoutMs: REPLAY_REQUEST_TIMEOUT_MS,
        transientAsWarning: true,
      });
    },
  };
}

export function createWorkerAbsenteeReplayPort(input: {
  env: WorkerEnv;
  apiBaseUrl: string;
  cronSecret: string;
  log: pino.Logger;
  localReplay: WorkerAbsenteeReplayPort | null;
}): WorkerAbsenteeReplayPort | null {
  if (input.env.ABSENTEE_REPLAY_OWNER === "worker") {
    return input.localReplay;
  }
  return createApiRollbackAbsenteeReplayPort({
    apiBaseUrl: input.apiBaseUrl,
    cronSecret: input.cronSecret,
    log: input.log,
  });
}

export function isWorkerAbsenteeReplayReady(input: {
  env: WorkerEnv;
  cronSecret: string;
  apiBaseUrl: string;
  localReplayReady: boolean;
}): boolean {
  if (input.env.ABSENTEE_REPLAY_OWNER === "api_rollback") {
    return input.cronSecret.trim().length > 0 && input.apiBaseUrl.trim().length > 0;
  }
  return input.localReplayReady;
}
