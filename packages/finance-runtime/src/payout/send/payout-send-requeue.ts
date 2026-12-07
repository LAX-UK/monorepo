import type { Database } from "@auction/db";
import type { IPayoutRepository, ITransactionRunner } from "@auction/persistence/interfaces";
import type { IDomainEventSinkPort } from "../../domain-event-sink-port.js";
import { type IPayoutSendRequeue, SEND_REQUEUED_PREFIX } from "./payout-send-recovery.service.js";

/**
 * Puts a payout's send back on the worker's queue by writing `payout.send_requested` again in the
 * outbox. It never sends: the worker's send looks at what Stripe holds before it creates anything.
 * Takes the seller's slot, then the payout row, like every path that moves a payout.
 */
export class PayoutSendRequeue implements IPayoutSendRequeue {
  constructor(
    private readonly deps: {
      runner: ITransactionRunner;
      payoutRepo: Pick<IPayoutRepository, "findById">;
      payoutRepoForTx: (tx: Database) => IPayoutRepository;
      events: IDomainEventSinkPort;
    },
  ) {}

  async requeue(payoutId: string, options: { mark: boolean }): Promise<boolean> {
    const seen = await this.deps.payoutRepo.findById(payoutId);
    if (!seen) return false;
    return await this.deps.runner.runInTransaction(async (tx) => {
      const r = this.deps.payoutRepoForTx(tx);
      await r.lockOpenPayoutSlot(seen.legalEntityId);
      const locked = await r.findByIdForUpdate(payoutId);
      if (!locked || locked.status !== "sending") return false;
      if (options.mark) {
        // Writing `sending` again leaves the send's clock alone.
        await r.updateStatusIfCurrent(payoutId, "sending", {
          status: "sending",
          failureReason: `${SEND_REQUEUED_PREFIX} queued again after it stalled`,
        });
      }
      await this.deps.events.withTx(tx).publish({
        aggregateType: "payout",
        aggregateId: payoutId,
        eventType: "payout.send_requested",
        payload: {
          legalEntityId: locked.legalEntityId,
          netAmount: locked.netAmount,
          currency: locked.currency,
          retry: false,
          requeued: true,
        },
        actorUserId: null,
        actingLegalEntityId: locked.legalEntityId,
      });
      return true;
    });
  }
}
