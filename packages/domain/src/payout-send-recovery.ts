/**
 * When a send that has not finished is looked at again, told to people, or given up on.
 *
 * Public API:
 * - `SEND_STALLED_AFTER_MS`: a payout in `sending` that nothing has touched for this long is resumed
 *   by the sweeper, and raised to people if it is still not moving.
 * - `PENDING_STALE_AFTER_MS`: a transfer written but never answered for this long belongs to a
 *   job that died; the reconcile step asks Stripe about it.
 * - `UNKNOWN_ALERT_AFTER_MS`: a transfer whose outcome is still unknown after this long is raised.
 * - `UNKNOWN_NEEDS_ATTENTION_AFTER_MS`: a transfer still unknown after a day is raised again and its
 *   payout is marked as needing attention. It is never given up on.
 * - `judgeUnresolvedTransfer(...)`: what the reconcile step does with one such transfer.
 */
export const SEND_STALLED_AFTER_MS = 15 * 60_000;
export const PENDING_STALE_AFTER_MS = 5 * 60_000;
export const UNKNOWN_ALERT_AFTER_MS = 60 * 60_000;
export const UNKNOWN_NEEDS_ATTENTION_AFTER_MS = 24 * 60 * 60_000;

/** What a Stripe lookup said about a transfer that was never answered. */
export type UnresolvedLookup = "found" | "not_found" | "blocked" | "lookup_failed";

export type UnresolvedTransferFacts = {
  /** Since when its outcome has been unknown: when its row was last changed, never when first written. */
  unresolvedSince: Date;
  lookup: UnresolvedLookup;
  now: Date;
};

export type UnresolvedJudgement = {
  /** Stripe holds the transfer: record it as created. */
  adopt: boolean;
  /** Raise it to finance, engineering and the ops inbox (after an hour). */
  alert: boolean;
  /**
   * Unknown for a full day: the payout is marked as needing attention and stays `sending`, with the
   * transfer unknown. It is never treated as not sent on its own: a person checks it with Stripe.
   */
  needsAttention: boolean;
};

/**
 * What the reconcile step does with a transfer whose outcome is unknown. It keeps looking for as
 * long as it takes: finding nothing proves nothing, so there is no point at which it gives up.
 */
export function judgeUnresolvedTransfer(facts: UnresolvedTransferFacts): UnresolvedJudgement {
  if (facts.lookup === "found") return { adopt: true, alert: false, needsAttention: false };
  const age = facts.now.getTime() - facts.unresolvedSince.getTime();
  return {
    adopt: false,
    alert: age >= UNKNOWN_ALERT_AFTER_MS,
    needsAttention: age >= UNKNOWN_NEEDS_ATTENTION_AFTER_MS,
  };
}

/** Whether a payout in `sending` has gone untouched long enough to be resumed. */
export function sendHasStalled(lastTouchedAt: Date, now: Date): boolean {
  return now.getTime() - lastTouchedAt.getTime() >= SEND_STALLED_AFTER_MS;
}
