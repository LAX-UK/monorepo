import type pino from "pino";
import { describe, expect, it, vi } from "vitest";

const postInternalCronJob = vi.hoisted(() => vi.fn());
vi.mock("../jobs/post-internal-cron-job.js", () => ({ postInternalCronJob }));

import { createApiRollbackAbsenteeReplayPort } from "./create-worker-absentee-replay.js";

describe("API rollback absentee replay port", () => {
  it("asks the API to replay the lot and repeats the request through a gateway outage", async () => {
    postInternalCronJob.mockResolvedValue({ ok: true, outcome: "completed" });
    const port = createApiRollbackAbsenteeReplayPort({
      apiBaseUrl: "http://api",
      cronSecret: "secret",
      log: {} as pino.Logger,
    });

    await port?.replayScheduledForLot("lot-1");

    expect(postInternalCronJob).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "replay-absentee-for-lot",
        body: { lotId: "lot-1" },
        gatewayRetry: { retries: 2, delayMs: 3_000 },
      }),
    );
  });
});
