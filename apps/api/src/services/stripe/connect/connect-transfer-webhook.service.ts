import type { PayoutTransferConfirmation } from "@auction/finance-runtime";
import type { ITransactionRunner } from "@auction/persistence/interfaces";
import type Stripe from "stripe";
import { tryClaimProcessedStripeEvent } from "../../../lib/stripe-processed-event.js";
import type { IPayoutMaintenanceService } from "../../interfaces/payout.js";
import {
  TRANSFER_EVENT_TYPES,
  stripeFeeFromTransfer,
  transferStatusFromEvent,
} from "./connect-transfer-shared.js";

/** A reversal of a transfer, as the payout ledger records it. */
export type TransferReversalFact = {
  id: string;
  amountMinor: number;
  created?: number | undefined;
  requestId?: string | null | undefined;
};

/** Lists every reversal Stripe holds for a transfer, when the event does not carry them all. */
export type TransferReversalLister = (stripeTransferId: string) => Promise<TransferReversalFact[]>;

const factOf = (reversal: Stripe.TransferReversal): TransferReversalFact => ({
  id: reversal.id,
  amountMinor: reversal.amount,
  created: reversal.created,
  requestId: reversal.metadata?.requestId ?? null,
});

/** Reconciles Stripe transfer webhooks into payout ledger state. */
export class ConnectTransferWebhookService {
  constructor(
    private readonly transactionRunner: ITransactionRunner,
    private readonly payoutService: IPayoutMaintenanceService,
    private readonly confirmation?: Pick<PayoutTransferConfirmation, "recordTransferCreated">,
    private readonly listReversals?: TransferReversalLister,
  ) {}

  async handleTransferEvent(event: Stripe.Event): Promise<{ processed: boolean }> {
    const eventType = event.type as string;
    if (!TRANSFER_EVENT_TYPES.has(eventType)) {
      return { processed: false };
    }

    const transfer = event.data.object as Stripe.Transfer;
    const isMetadataOnly = eventType === "transfer.updated";
    // Read before the transaction: no Stripe call is made while a claim or lock is held.
    const reversals =
      eventType === "transfer.reversed" ? await this.reversalsOf(transfer) : undefined;

    return this.transactionRunner.runInTransaction(async (tx) => {
      const { claimed } = await tryClaimProcessedStripeEvent(
        tx,
        event.id,
        "stripe_connect_transfer",
      );
      if (!claimed) {
        return { processed: true };
      }

      if (isMetadataOnly) {
        return { processed: true };
      }

      if (reversals) {
        const outcome = await this.payoutService.recordTransferReversals({
          stripeTransferId: transfer.id,
          payoutId: transfer.metadata?.payoutId,
          transferAmountMinor: transfer.amount,
          reversals,
          stripeEventId: event.id,
        });
        return { processed: outcome.known };
      }

      // A transfer of the one-transfer-per-sale send is told apart by the kind it carries. It is
      // confirmed against its own disbursement and never marks the whole payout paid by itself.
      if (transfer.metadata?.transferKind !== undefined) {
        // Nothing is claimed for a transfer nobody here can place yet: the claim rolls back, so
        // Stripe sends the event again once the transfer's disbursement is recorded.
        if (!this.confirmation) throw new Error("payout_transfer_confirmation_not_configured");
        const outcome = await this.confirmation.recordTransferCreated({
          stripeTransferId: transfer.id,
          disbursementId: transfer.metadata.disbursementId ?? null,
          amountMinor: transfer.amount,
          occurredAt: transfer.created ? new Date(transfer.created * 1000) : new Date(),
        });
        if (!outcome.known) throw new Error(`payout_transfer_not_known:${transfer.id}`);
        return { processed: true };
      }

      const reconciled = await this.payoutService.reconcileStripeTransfer({
        stripeTransferId: transfer.id,
        payoutId: transfer.metadata?.payoutId,
        status: transferStatusFromEvent(),
        stripeFee: stripeFeeFromTransfer(transfer),
        failureReason: transfer.metadata?.failureReason ?? null,
        occurredAt: transfer.created ? new Date(transfer.created * 1000) : new Date(),
      });
      return { processed: reconciled !== null };
    });
  }

  /**
   * Every reversal of the transfer. The event carries the ten most recent; when it says more were
   * made than it lists, all of them are read from Stripe, so no reversal is missed and the total
   * recorded always matches Stripe's.
   */
  private async reversalsOf(transfer: Stripe.Transfer): Promise<TransferReversalFact[]> {
    const embedded = (transfer.reversals?.data ?? []).map(factOf);
    const listed = embedded.reduce((sum, reversal) => sum + reversal.amountMinor, 0);
    const complete =
      !transfer.reversals?.has_more && listed === (transfer.amount_reversed ?? listed);
    if (complete) return embedded;
    if (!this.listReversals) {
      throw new Error(`transfer_reversals_incomplete:${transfer.id}`);
    }
    return await this.listReversals(transfer.id);
  }
}
