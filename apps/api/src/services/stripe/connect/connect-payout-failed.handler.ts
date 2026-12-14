import type { Database } from "@auction/db";
import type { IUnappliedMoneyRecorder } from "@auction/finance-runtime";
import type {
  ILegalEntityConnectReader,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type Stripe from "stripe";
import { tryClaimProcessedStripeEvent } from "../../../lib/stripe-processed-event.js";
import type { IDomainEventSink } from "../../domain-event-sink.js";

/** Stripe events that say a connected account's own payout to their bank did not arrive. */
export const PAYOUT_FAILED_EVENT_TYPES: ReadonlySet<string> = new Set(["payout.failed"]);

/**
 * When the seller's own bank returns a payout from their Stripe account, the money is back in their
 * Stripe balance and the seller has not been paid in the way they expect. The payout is matched to
 * the seller by its connected account, recorded once on the seller's Activity, and raised to
 * finance with the ops inbox copied (the same finance task as other money that needs a person).
 * Each Stripe event is handled once, and each Stripe payout is raised once however often reported.
 */
export class ConnectPayoutFailedHandler {
  constructor(
    private readonly deps: {
      transactionRunner: ITransactionRunner;
      accounts: Pick<ILegalEntityConnectReader, "findLegalEntityRowByStripeAccountId">;
      events: IDomainEventSink;
      unappliedMoney: Pick<IUnappliedMoneyRecorder, "record">;
    },
  ) {}

  async handle(event: Stripe.Event): Promise<{ processed: boolean }> {
    const accountId = typeof event.account === "string" ? event.account : null;
    const payout = event.data.object as Stripe.Payout;
    if (!accountId || payout.object !== "payout") return { processed: false };
    const entity = await this.deps.accounts.findLegalEntityRowByStripeAccountId(accountId);
    if (!entity) return { processed: false };

    await this.deps.transactionRunner.runInTransaction(async (tx) => {
      const { claimed } = await tryClaimProcessedStripeEvent(tx, event.id, "stripe_connect");
      if (!claimed) return;
      await this.record(tx as Database, entity.id, payout, event.id);
    });
    return { processed: true };
  }

  private async record(
    tx: Database,
    legalEntityId: string,
    payout: Stripe.Payout,
    stripeEventId: string,
  ): Promise<void> {
    await this.deps.events.withTx(tx).publish({
      aggregateType: "legal_entity",
      aggregateId: legalEntityId,
      eventType: "payout.seller_bank_payout_failed",
      payload: {
        legalEntityId,
        stripePayoutId: payout.id,
        amountMinor: payout.amount,
        currency: payout.currency.toUpperCase(),
        failureCode: payout.failure_code ?? null,
        stripeEventId,
      },
      actorUserId: null,
      actingLegalEntityId: legalEntityId,
      schemaVersion: 1,
      producer: "apps/api",
    });
    await this.deps.unappliedMoney.record(
      tx,
      {
        reason: "seller_bank_payout_failed",
        paymentId: null,
        paymentGroupId: null,
        stripePaymentIntentId: null,
        stripeChargeId: null,
        stripeCustomerId: null,
        // One task per Stripe payout, however often it is reported.
        stripeEventId: `seller_bank_payout_failed:${payout.id}`,
        amountCents: payout.amount,
        currency: payout.currency.toUpperCase(),
      },
      legalEntityId,
    );
  }
}
