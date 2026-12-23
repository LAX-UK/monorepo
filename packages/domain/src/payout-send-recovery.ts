/**
 * When a send that has not finished is looked at again, told to people, or given up on.
 *
 * Public API:
 * - `SEND_STALLED_AFTER_MS`: a payout in `sending` that nothing has touched for this long is resumed
 *   by the sweeper, and raised to people if it is still not moving.
 * - `STRIPE_TRANSFER_REQUEST_TIMEOUT_MS`, `LONGEST_TRANSFER_STEP_MS`: every Stripe request of a
 *   transfer step is bounded, so the longest a step can take is known.
 * - `PENDING_STALE_AFTER_MS`: a transfer written but never answered for this long belongs to a
 *   job that died, well beyond the longest a step can take; only then does the reconcile step treat
 *   its request as gone (and re-check its lot).
 * - `requeueDue(...)`: the sweep queues a stalled send again with a growing wait, with no end.
 * - `UNKNOWN_ALERT_AFTER_MS`: a transfer whose outcome is still unknown after this long is raised.
 * - `UNKNOWN_NEEDS_ATTENTION_AFTER_MS`: a transfer still unknown after a day is raised again and its
 *   payout is marked as needing attention. It is never given up on.
 * - `judgeUnresolvedTransfer(...)`: what the reconcile step does with one such transfer.
 */
export const SEND_STALLED_AFTER_MS = 15 * 60_000;

/** Every Stripe request a transfer step makes (a lookup page, the create) is cut off after this. */
export const STRIPE_TRANSFER_REQUEST_TIMEOUT_MS = 20_000;
/** Attempts the step's retry makes per request, and the waits between them (2 s, then 4 s). */
const STEP_ATTEMPTS = 3;
const STEP_BACKOFF_MS = 6_000;
/**
 * The longest one transfer step can take: a lookup and a create, each tried up to three times with
 * the waits between, for a payout whose transfers fit one page of the lookup. A payout of hundreds
 * of transfers needs more pages, and 15 minutes still covers over a dozen of them.
 */
export const LONGEST_TRANSFER_STEP_MS =
  2 * (STEP_ATTEMPTS * STRIPE_TRANSFER_REQUEST_TIMEOUT_MS + STEP_BACKOFF_MS);
export const PENDING_STALE_AFTER_MS = 15 * 60_000;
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

const REQUEUE_BACKOFF_CAP_MS = 6 * 60 * 60_000;

/**
 * Whether a stalled send is due to be queued again: the wait doubles with each time it was queued
 * (15 minutes, 30, an hour, ... up to six hours) and never ends, so a send that cannot finish yet
 * (Stripe unreachable, not connected) goes on being retried until it can.
 */
export function requeueDue(input: {
  lastActivityAt: Date;
  requeueCount: number;
  now: Date;
}): boolean {
  const wait = Math.min(
    SEND_STALLED_AFTER_MS * 2 ** Math.min(input.requeueCount, 10),
    REQUEUE_BACKOFF_CAP_MS,
  );
  return input.now.getTime() - input.lastActivityAt.getTime() >= wait;
}

/** Whether a payout in `sending` has gone untouched long enough to be resumed. */
export function sendHasStalled(lastTouchedAt: Date, now: Date): boolean {
  return now.getTime() - lastTouchedAt.getTime() >= SEND_STALLED_AFTER_MS;
}
