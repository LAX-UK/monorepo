import type { IPayoutAccountingFactsReader } from "@auction/persistence/interfaces";
import type { IWorkerDomainEventSink } from "../../interfaces/worker-domain-event-sink.js";

/** How far back a payout is looked at: older ones belong to a deliberate backfill, not to this. */
const LOOK_BACK_MS = 60 * 24 * 60 * 60_000;
const DEFAULT_BATCH = 50;
/**
 * One look a minute is plenty for a safety net, and keeps the query off every projector tick. The
 * limit is per replica (each worker process keeps its own clock): two replicas may both list the
 * same payout and both write its event, which is harmless, since the books raise one bill however
 * many events arrive.
 */
const DEFAULT_EVERY_MS = 60_000;

export interface AccountingPayoutBillReconcileDeps {
  readonly payouts: Pick<IPayoutAccountingFactsReader, "payoutsWithoutBillDue">;
  readonly events: Pick<IWorkerDomainEventSink, "publish">;
  readonly now: () => Date;
  readonly log: { info(details: Record<string, unknown>, message: string): void };
  readonly batch?: number;
  readonly everyMs?: number;
}

/**
 * A safety net that makes a payout's bill independent of which release wrote its exit. A payout
 * that has left `scheduled` but has no `payout.bill_due` event (it left under a release that did
 * not announce, or the event was lost) gets one written here, once. The books route then does what
 * it always does with that event: skip it if the bill exists, raise it if not. Bounded (one batch
 * a minute, recent payouts only) and idempotent (a payout with an event is never listed again).
 */
export class AccountingPayoutBillReconcile {
  private lastRunAt = 0;

  constructor(private readonly deps: AccountingPayoutBillReconcileDeps) {}

  async tick(): Promise<{ announced: number }> {
    const now = this.deps.now();
    if (now.getTime() - this.lastRunAt < (this.deps.everyMs ?? DEFAULT_EVERY_MS)) {
      return { announced: 0 };
    }
    this.lastRunAt = now.getTime();
    const gaps = await this.deps.payouts.payoutsWithoutBillDue(
      new Date(now.getTime() - LOOK_BACK_MS),
      this.deps.batch ?? DEFAULT_BATCH,
    );
    for (const gap of gaps) {
      await this.deps.events.publish({
        aggregateType: "payout",
        aggregateId: gap.payoutId,
        eventType: "payout.bill_due",
        payload: {
          legalEntityId: gap.legalEntityId,
          netAmount: gap.netAmount,
          currency: gap.currency,
          status: gap.status,
        },
        actorUserId: null,
        actingLegalEntityId: gap.legalEntityId,
      });
    }
    if (gaps.length > 0) {
      this.deps.log.info({ announced: gaps.length }, "accounting_payout_bills_announced");
    }
    return { announced: gaps.length };
  }
}
