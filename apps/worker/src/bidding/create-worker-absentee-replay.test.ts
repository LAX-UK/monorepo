import { ReplayUnavailableError } from "@auction/lot-lifecycle-app";
import type pino from "pino";
import { beforeEach, describe, expect, it, vi } from "vitest";

const postInternalCronJob = vi.hoisted(() => vi.fn());
vi.mock("../jobs/post-internal-cron-job.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../jobs/post-internal-cron-job.js")>()),
  postInternalCronJob,
}));

import { TransientCronError } from "../jobs/post-internal-cron-job.js";
import { createApiRollbackAbsenteeReplayPort } from "./create-worker-absentee-replay.js";

function port() {
  const created = createApiRollbackAbsenteeReplayPort({
    apiBaseUrl: "http://api",
    cronSecret: "secret",
    log: {} as pino.Logger,
  });
  if (!created) throw new Error("port not created");
  return created;
}

describe("API rollback absentee replay port", () => {
  beforeEach(() => postInternalCronJob.mockReset());

  it("asks the API to replay the lot with a short wait and no repeat of its own", async () => {
    postInternalCronJob.mockResolvedValue({ ok: true, outcome: "completed" });

    await port().replayScheduledForLot("lot-1");

    const call = postInternalCronJob.mock.calls[0]?.[0];
    expect(call).toMatchObject({
      path: "replay-absentee-for-lot",
      body: { lotId: "lot-1" },
      timeoutMs: 10_000,
      transientAsWarning: true,
    });
    expect(call).not.toHaveProperty("gatewayRetry");
  });

  it("reports an unreachable API (gateway, connection or timeout) as unavailable", async () => {
    postInternalCronJob.mockRejectedValueOnce(new TransientCronError("replay_failed:502"));
    await expect(port().replayScheduledForLot("lot-1")).rejects.toBeInstanceOf(
      ReplayUnavailableError,
    );

    postInternalCronJob.mockRejectedValueOnce(new Error("replay-absentee-for-lot_failed:timeout"));
    await expect(port().replayScheduledForLot("lot-1")).rejects.toBeInstanceOf(
      ReplayUnavailableError,
    );
  });

  it("lets any other failure through as it is, so one bad lot does not stop the sweep", async () => {
    postInternalCronJob.mockRejectedValueOnce(new Error("replay-absentee-for-lot_failed:500"));

    await expect(port().replayScheduledForLot("lot-1")).rejects.toThrow(/failed:500/);
    await expect(port().replayScheduledForLot("lot-1")).resolves.toBeUndefined();
  });
});
