import { DelayedError } from "bullmq";
import { describe, expect, it, vi } from "vitest";
import { deferJobUntil } from "./defer-job.js";

describe("deferJobUntil", () => {
  it("moves the job to the given time and signals BullMQ that it was delayed", async () => {
    const job = { moveToDelayed: vi.fn(async () => {}) };
    const until = new Date("2026-12-01T10:00:00Z");

    await expect(deferJobUntil(job, "tok", until)).rejects.toBeInstanceOf(DelayedError);
    expect(job.moveToDelayed).toHaveBeenCalledWith(until.getTime(), "tok");
  });

  it("fails loudly when there is no worker token to move the job with", async () => {
    const job = { moveToDelayed: vi.fn() };

    await expect(deferJobUntil(job, undefined, new Date())).rejects.toThrow(
      "defer_job_token_missing",
    );
    expect(job.moveToDelayed).not.toHaveBeenCalled();
  });
});
