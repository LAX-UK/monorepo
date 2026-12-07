import { PENDING_STALE_AFTER_MS, SEND_STALLED_AFTER_MS, minorOfAmount } from "@auction/domain";
import type { IPayoutRepository, IPayoutSendRepository } from "@auction/persistence/interfaces";
import type { PayoutSendService } from "./payout-send.service.js";

/** Who is told when a send is stuck. Written so the same stuck payout is raised once a day. */
export interface IPayoutSendAlerts {
  /** A payout has stayed in `sending` for longer than a send takes. */
  stalled(input: { payoutId: string; amountMinor: number; since: Date }): Promise<void>;
  /** A transfer's outcome is still unknown, or it cannot be looked up. */
  outcomeUnknown(input: {
    payoutId: string;
    disbursementId: string;
    amountMinor: number;
    since: Date;
  }): Promise<void>;
}

export type PayoutSendRecoveryDeps = {
  send: Pick<PayoutSendService, "execute" | "reconcileTransfer" | "settleAsIs">;
  sendRepo: Pick<
    IPayoutSendRepository,
    "listStalledSendingPayouts" | "listUnresolvedDisbursements"
  >;
  payoutRepo: Pick<IPayoutRepository, "findById">;
  alerts: IPayoutSendAlerts;
  log: { warn(fields: Record<string, unknown>, message: string): void };
};

export type SweepSummary = { found: number; settled: number; stillSending: number; failed: number };
export type ReconcileSummary = {
  checked: number;
  adopted: number;
  expired: number;
  alerted: number;
  failed: number;
};

const SWEEP_BATCH = 50;
const RECONCILE_BATCH = 100;

/**
 * Finishes sends that stopped, and settles transfers nobody answered. It creates no transfer of
 * its own: every transfer it causes goes through `PayoutSendService`, which looks at what Stripe
 * already holds before it creates anything and writes each one under its own key.
 *
 * - `sweep`: a payout in `sending` that nothing has touched for fifteen minutes is sent again
 *   (what is done is kept, what is pending is resumed, what is left is sent). One that is still
 *   `sending` afterwards is raised.
 * - `reconcile`: every transfer whose outcome is unknown, or that was written and never asked for,
 *   is looked up in Stripe. A transfer found is recorded. One that Stripe has not shown for a full
 *   day is recorded as not sent. One still open after an hour, or that cannot be looked up, is
 *   raised. The payouts it touched are then settled.
 */
export class PayoutSendRecovery {
  constructor(private readonly deps: PayoutSendRecoveryDeps) {}

  async sweep(now: Date = new Date()): Promise<SweepSummary> {
    const { send, sendRepo, payoutRepo, alerts, log } = this.deps;
    const ids = await sendRepo.listStalledSendingPayouts(
      new Date(now.getTime() - SEND_STALLED_AFTER_MS),
      SWEEP_BATCH,
    );
    const summary: SweepSummary = { found: ids.length, settled: 0, stillSending: 0, failed: 0 };
    for (const payoutId of ids) {
      try {
        const result = await send.execute(payoutId);
        if (result.state !== "waiting") {
          summary.settled += 1;
          continue;
        }
        const payout = await payoutRepo.findById(payoutId);
        if (payout?.status !== "sending") {
          summary.settled += 1;
          continue;
        }
        summary.stillSending += 1;
        await alerts.stalled({
          payoutId,
          amountMinor: minorOfAmount(payout.netAmount),
          since: payout.createdAt,
        });
      } catch (error) {
        // One payout's failure never stops the rest; it is tried again on the next pass.
        log.warn({ payoutId, error: String(error) }, "payout_send_sweep_failed");
        summary.failed += 1;
      }
    }
    return summary;
  }

  async reconcile(now: Date = new Date()): Promise<ReconcileSummary> {
    const { send, sendRepo, alerts, log } = this.deps;
    const rows = await sendRepo.listUnresolvedDisbursements(
      new Date(now.getTime() - PENDING_STALE_AFTER_MS),
      RECONCILE_BATCH,
    );
    const summary: ReconcileSummary = {
      checked: rows.length,
      adopted: 0,
      expired: 0,
      alerted: 0,
      failed: 0,
    };
    // Found transfers let their payout go on sending the rest. A transfer given up on does not: the
    // payout is settled as it stands, so staff decide whether the line is sent again.
    const touched = new Set<string>();
    const givenUp = new Set<string>();
    for (const row of rows) {
      // A transfer written and never asked for belongs to a job that died: the send resumes it.
      if (row.status === "pending") {
        touched.add(row.payoutId);
        continue;
      }
      try {
        const result = await send.reconcileTransfer(row.id, now);
        if (result.change === "adopted") summary.adopted += 1;
        if (result.change === "expired") {
          summary.expired += 1;
          givenUp.add(row.payoutId);
        }
        if (result.change === "adopted") touched.add(row.payoutId);
        if (result.alert) {
          summary.alerted += 1;
          await alerts.outcomeUnknown({
            payoutId: row.payoutId,
            disbursementId: row.id,
            amountMinor: row.amountMinor,
            since: row.updatedAt,
          });
        }
      } catch (error) {
        log.warn({ disbursementId: row.id, error: String(error) }, "payout_send_reconcile_failed");
        summary.failed += 1;
      }
    }
    for (const payoutId of givenUp) {
      try {
        await send.settleAsIs(payoutId);
      } catch (error) {
        log.warn({ payoutId, error: String(error) }, "payout_send_reconcile_settle_failed");
        summary.failed += 1;
      }
    }
    for (const payoutId of touched) {
      if (givenUp.has(payoutId)) continue;
      try {
        await send.execute(payoutId);
      } catch (error) {
        log.warn({ payoutId, error: String(error) }, "payout_send_reconcile_settle_failed");
        summary.failed += 1;
      }
    }
    return summary;
  }
}
