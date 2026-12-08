import { SEND_STALLED_AFTER_MS } from "@auction/domain";
import { type SQL, sql } from "drizzle-orm";

/**
 * The facts of a send that stopped, as SQL, so the staff list, the sweep and the retry under the
 * payout's lock all read one rule. `payoutRef` is the payout table or the alias it has in the query.
 */

/** When anything last happened to the send: its press, its last requeue or its latest transfer change. */
export function sendLastActivitySql(payoutRef: SQL): SQL {
  return sql`GREATEST(
    COALESCE(${payoutRef}.send_requeued_at, ${payoutRef}.send_requested_at, ${payoutRef}.frozen_at, ${payoutRef}.created_at),
    COALESCE((SELECT max(d.updated_at) FROM payout_disbursement d
               WHERE d.payout_id = ${payoutRef}.id), '-infinity'::timestamptz))`;
}

/**
 * The one stalled rule: a payout in `sending` whose last activity is older than `cutoff`. The sweep
 * (with the cutoff it was given) and the staff list and retry (with `SEND_STALLED_AFTER_MS` before
 * now) both read it, so a send the sweep has just queued again (a fresh `send_requeued_at`) is
 * active, not stalled.
 */
export function sendIdleBeforeSql(payoutRef: SQL, cutoff: SQL): SQL {
  return sql`(${payoutRef}.status = 'sending' AND ${sendLastActivitySql(payoutRef)} < ${cutoff})`;
}

/**
 * A payout in `sending` whose send is not moving: nothing has touched it for `SEND_STALLED_AFTER_MS`.
 * A send a worker is working on right now, or one the sweep has just queued again, is not stalled.
 */
export function sendStalledSql(payoutRef: SQL): SQL {
  return sendIdleBeforeSql(
    payoutRef,
    sql`now() - (${SEND_STALLED_AFTER_MS}::double precision * interval '1 millisecond')`,
  );
}

/**
 * A transfer of the per-line send is waiting on Stripe: written and not answered, or of unknown
 * outcome. Legacy whole-net rows are not part of the per-line send and do not count.
 */
export function sendWaitingOnStripeSql(payoutRef: SQL): SQL {
  return sql`EXISTS (
    SELECT 1 FROM payout_disbursement w
     WHERE w.payout_id = ${payoutRef}.id AND w.method = 'stripe' AND NOT w.legacy
       AND w.voided_at IS NULL AND w.status IN ('pending', 'outcome_unknown'))`;
}

/**
 * Pence of the payout's net that no live transfer covers (created, pending or unknown, per line or
 * extra): what a retry would send, as far as a list can tell. The retry works it out again.
 */
export function sendUnsentMinorSql(payoutRef: SQL): SQL {
  return sql`GREATEST(0, round(${payoutRef}.net_amount * 100)::bigint - COALESCE((
    SELECT sum(u.amount_minor) FROM payout_disbursement u
     WHERE u.payout_id = ${payoutRef}.id AND u.method = 'stripe' AND NOT u.legacy
       AND u.voided_at IS NULL AND u.status IN ('created', 'pending', 'outcome_unknown')), 0))::float8`;
}
