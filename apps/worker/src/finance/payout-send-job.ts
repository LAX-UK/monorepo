import type { PayoutSendService } from "@auction/finance-runtime";

/**
 * Whether this worker may send payouts right now:
 * - `ready`: yes;
 * - `paused`: the payout switch (`DISABLE_PAYOUT_SETTLEMENT`) is on. A press is still recorded and
 *   waits; it is sent when the switch is off again;
 * - `stripe_not_configured`: this worker has no Stripe key, so it must refuse loudly and never take
 *   a request it cannot send.
 */
export type PayoutSendGate = "ready" | "paused" | "stripe_not_configured";

export type PayoutSendJob = {
  gate(): PayoutSendGate;
  /** Sends the payout's transfers within the time budget; throws when the worker may not send. */
  run(payoutId: string, budgetMs: number): Promise<unknown>;
};

/** One payout's send, behind the switch and the Stripe check. */
export function createPayoutSendJob(input: {
  send: Pick<PayoutSendService, "execute" | "isConfigured">;
  paused: () => boolean;
  now?: () => number;
}): PayoutSendJob {
  const now = input.now ?? Date.now;
  const gate = (): PayoutSendGate =>
    input.paused() ? "paused" : input.send.isConfigured() ? "ready" : "stripe_not_configured";
  return {
    gate,
    async run(payoutId, budgetMs) {
      const state = gate();
      // A refusal fails the job, so it is retried later and shows in Failed jobs: never swallowed.
      if (state !== "ready") throw new Error(`payout_send_${state}`);
      return await input.send.execute(payoutId, { deadline: now() + budgetMs });
    },
  };
}
