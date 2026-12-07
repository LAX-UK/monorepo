import {
  PENDING_STALE_AFTER_MS,
  SEND_STALLED_AFTER_MS,
  minorOfAmount,
  requeueDue,
} from "@auction/domain";
import type { IPayoutRepository, IPayoutSendRepository } from "@auction/persistence/interfaces";
import type { PayoutSendService } from "./payout-send.service.js";

/** Who is told when a send is stuck. Written so the same stuck payout is raised once a day. */
export interface IPayoutSendAlerts {
  /** A payout has stayed in `sending` for longer than a send takes, even after it was queued again. */
  stalled(input: {
    payoutId: string;
    amountMinor: number;
    currency: string;
    since: Date;
  }): Promise<void>;
  /** A transfer's outcome is still unknown (after an hour, and again after a day), or cannot be looked up. */
  outcomeUnknown(input: {
    payoutId: string;
    disbursementId: string;
    amountMinor: number;
    currency: string;
    since: Date;
    /** Unknown for a day: the payout needs attention. */
    overdue: boolean;
  }): Promise<void>;
  /**
   * Stripe reported a transfer for a line that was not live: one we recorded as refused or never
   * sent. `conflict`: another transfer is live for the line, so the late one was not recorded and
   * finance decides what to do with the money.
   */
  lateTransfer(input: {
    payoutId: string;
    disbursementId: string;
    stripeTransferId: string;
    amountMinor: number;
    currency: string;
    conflict: boolean;
  }): Promise<void>;
}

/** Puts a payout's send back on the worker's queue (through the outbox), once per stall. */
export interface IPayoutSendRequeue {
  /**
   * Writes `payout.send_requested` again; false when the payout is not `sending`. `mark`: counts the
   * requeue on the payout (the sweep does), so the next one waits longer.
   */
  requeue(payoutId: string, options: { mark: boolean }): Promise<boolean>;
}

export type PayoutSendRecoveryDeps = {
  send: Pick<PayoutSendService, "reconcileTransfer" | "resumePending">;
  sendRepo: Pick<
    IPayoutSendRepository,
    "listStalledSends" | "listUnresolvedDisbursements" | "findSendRequestedAt"
  >;
  payoutRepo: Pick<IPayoutRepository, "findById">;
  requeue: IPayoutSendRequeue;
  alerts: IPayoutSendAlerts;
  log: { warn(fields: Record<string, unknown>, message: string): void };
};

export type SweepSummary = {
  found: number;
  requeued: number;
  alerted: number;
  settled: number;
  failed: number;
};
export type ReconcileSummary = {
  checked: number;
  adopted: number;
  resumed: number;
  alerted: number;
  overdue: number;
  failed: number;
};

const SWEEP_BATCH = 50;
const RECONCILE_BATCH = 100;

/**
 * Finishes sends that stopped, and settles transfers nobody answered. It sends nothing itself:
 * every transfer it causes is made by the send, which the worker runs from the `payout.send_requested`
 * event, and which looks at what Stripe already holds before it creates anything.
 *
 * - `sweep`: a payout in `sending` that nothing has touched for fifteen minutes is queued again
 *   through the outbox, then again after longer and longer waits (up to six hours), with no end: a
 *   send that cannot finish yet (Stripe unreachable, not connected) goes on being retried. One that
 *   has been queued again and is still stalled is raised to finance, at most once a day.
 * - `reconcile`: each transfer whose outcome is unknown, or that was written and never asked for,
 *   is looked up in Stripe and resumed (re-checking its lot first when it is old). A transfer found
 *   is recorded. One still unknown after an hour is raised, and after a day raised again with its
 *   payout marked as needing attention; it is never treated as not sent. A payout whose transfer
 *   was resolved is queued again, so the send can go on with the rest.
 */
export class PayoutSendRecovery {
  constructor(private readonly deps: PayoutSendRecoveryDeps) {}

  async sweep(now: Date = new Date()): Promise<SweepSummary> {
    const { sendRepo, payoutRepo, requeue, alerts, log } = this.deps;
    const stalled = await sendRepo.listStalledSends(
      new Date(now.getTime() - SEND_STALLED_AFTER_MS),
      SWEEP_BATCH,
    );
    const summary: SweepSummary = {
      found: stalled.length,
      requeued: 0,
      alerted: 0,
      settled: 0,
      failed: 0,
    };
    for (const { id: payoutId, requeueCount, lastActivityAt } of stalled) {
      try {
        const payout = await payoutRepo.findById(payoutId);
        if (payout?.status !== "sending") {
          summary.settled += 1;
          continue;
        }
        // Still stalled after it was queued again: raise it (one task a day), whatever the wait.
        if (requeueCount >= 1) {
          summary.alerted += 1;
          await alerts.stalled({
            payoutId,
            amountMinor: minorOfAmount(payout.netAmount),
            currency: payout.currency,
            since: (await sendRepo.findSendRequestedAt(payoutId)) ?? payout.createdAt,
          });
        }
        if (!requeueDue({ lastActivityAt, requeueCount, now })) continue;
        if (await requeue.requeue(payoutId, { mark: true })) summary.requeued += 1;
      } catch (error) {
        // One payout's failure never stops the rest; it is tried again on the next pass.
        log.warn({ payoutId, error: String(error) }, "payout_send_sweep_failed");
        summary.failed += 1;
      }
    }
    return summary;
  }

  async reconcile(now: Date = new Date()): Promise<ReconcileSummary> {
    const { send, sendRepo, requeue, alerts, log } = this.deps;
    const rows = await sendRepo.listUnresolvedDisbursements(
      new Date(now.getTime() - PENDING_STALE_AFTER_MS),
      RECONCILE_BATCH,
    );
    const summary: ReconcileSummary = {
      checked: rows.length,
      adopted: 0,
      resumed: 0,
      alerted: 0,
      overdue: 0,
      failed: 0,
    };
    const touched = new Set<string>();
    for (const row of rows) {
      try {
        if (row.status === "pending") {
          const result = await send.resumePending(row.id, now);
          if (result.change !== "unchanged") {
            summary.resumed += 1;
            touched.add(row.payoutId);
          }
          continue;
        }
        const result = await send.reconcileTransfer(row.id, now);
        if (result.change === "adopted") {
          summary.adopted += 1;
          touched.add(row.payoutId);
        }
        if (result.overdue) summary.overdue += 1;
        if (result.alert) {
          summary.alerted += 1;
          await alerts.outcomeUnknown({
            payoutId: row.payoutId,
            disbursementId: row.id,
            amountMinor: row.amountMinor,
            currency: row.currency,
            since: row.updatedAt,
            overdue: result.overdue,
          });
        }
      } catch (error) {
        log.warn({ disbursementId: row.id, error: String(error) }, "payout_send_reconcile_failed");
        summary.failed += 1;
      }
    }
    // The send, not this step, goes on with what is left of a payout whose transfer was resolved.
    for (const payoutId of touched) {
      try {
        await requeue.requeue(payoutId, { mark: false });
      } catch (error) {
        log.warn({ payoutId, error: String(error) }, "payout_send_reconcile_requeue_failed");
        summary.failed += 1;
      }
    }
    return summary;
  }
}
