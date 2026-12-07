/**
 * When a send that has not finished is looked at again, told to people, or given up on.
 *
 * Public API:
 * - `SEND_STALLED_AFTER_MS`: a payout in `sending` that nothing has touched for this long is resumed
 *   by the sweeper, and raised to people if it is still not moving.
 * - `PENDING_STALE_AFTER_MS`: a transfer written but never answered for this long belongs to a
 *   job that died; the reconcile step asks Stripe about it.
 * - `UNKNOWN_ALERT_AFTER_MS`: a transfer whose outcome is still unknown after this long is raised.
 * - `UNKNOWN_EXPIRES_AFTER_MS`: Stripe forgets idempotency keys after 24 hours, so a transfer that
 *   Stripe's whole list has not shown for that long, with no request still able to be in flight,
 *   is treated as never made and can be sent again.
 * - `judgeUnresolvedTransfer(...)`: what the reconcile step does with one such transfer.
 */
export const SEND_STALLED_AFTER_MS = 15 * 60_000;
export const PENDING_STALE_AFTER_MS = 5 * 60_000;
export const UNKNOWN_ALERT_AFTER_MS = 60 * 60_000;
export const UNKNOWN_EXPIRES_AFTER_MS = 24 * 60 * 60_000;

/** What a Stripe lookup said about a transfer that was never answered. */
export type UnresolvedLookup = "found" | "not_found" | "blocked" | "lookup_failed";

export type UnresolvedTransferFacts = {
  status: "pending" | "outcome_unknown";
  /** Since when its outcome has been unknown: when its row was last changed, never when it was first written. */
  unresolvedSince: Date;
  lookup: UnresolvedLookup;
  now: Date;
};

export type UnresolvedJudgement = {
  /** Stripe holds the transfer: record it as created. */
  adopt: boolean;
  /**
   * Nothing was found for a full period, so the transfer is treated as never made: it is recorded
   * as not sent and the line can be sent again under a new key. Never after a failed lookup, a
   * blocked one, or a transfer that has been found.
   */
  expire: boolean;
  /** Raise it to finance, engineering and the ops inbox. */
  alert: boolean;
};

export function judgeUnresolvedTransfer(facts: UnresolvedTransferFacts): UnresolvedJudgement {
  const age = facts.now.getTime() - facts.unresolvedSince.getTime();
  if (facts.lookup === "found") return { adopt: true, expire: false, alert: false };
  const expire =
    facts.lookup === "not_found" &&
    facts.status === "outcome_unknown" &&
    age >= UNKNOWN_EXPIRES_AFTER_MS;
  // A transfer Stripe cannot be asked about, or that cannot be adopted, is only ever for a person.
  const alert = !expire && age >= UNKNOWN_ALERT_AFTER_MS;
  return { adopt: false, expire, alert };
}

/** Whether a payout in `sending` has gone untouched long enough to be resumed. */
export function sendHasStalled(lastTouchedAt: Date, now: Date): boolean {
  return now.getTime() - lastTouchedAt.getTime() >= SEND_STALLED_AFTER_MS;
}
