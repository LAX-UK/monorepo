import { describe, expect, it, vi } from "vitest";
import { createPayoutSendJob } from "./payout-send-job.js";

const send = (configured = true) => ({
  execute: vi.fn().mockResolvedValue({ state: "settled" }),
  isConfigured: () => configured,
});

describe("createPayoutSendJob", () => {
  it("sends the payout within its time budget", async () => {
    const sender = send();
    const job = createPayoutSendJob({ send: sender, paused: () => false, now: () => 1_000 });
    expect(job.gate()).toBe("ready");
    await expect(job.run("p1", 4 * 60_000)).resolves.toEqual({ state: "settled" });
    expect(sender.execute).toHaveBeenCalledWith("p1", { deadline: 1_000 + 4 * 60_000 });
  });

  it("is paused by the payout switch: the job fails and nothing is sent", async () => {
    const sender = send();
    const job = createPayoutSendJob({ send: sender, paused: () => true });
    expect(job.gate()).toBe("paused");
    await expect(job.run("p1", 1)).rejects.toThrow("payout_send_paused");
    expect(sender.execute).not.toHaveBeenCalled();
  });

  it("refuses loudly where Stripe is not connected, never taking the request", async () => {
    const sender = send(false);
    const job = createPayoutSendJob({ send: sender, paused: () => false });
    expect(job.gate()).toBe("stripe_not_configured");
    await expect(job.run("p1", 1)).rejects.toThrow("payout_send_stripe_not_configured");
    expect(sender.execute).not.toHaveBeenCalled();
  });
});
