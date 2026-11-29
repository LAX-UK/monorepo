import type {
  IPaymentRefundLedger,
  IPaymentRefundReconcileRepository,
  ITransactionRunner,
  PaymentRefundReconcilePayload,
} from "@auction/persistence/interfaces";
import {
  type IPaymentWriteRepository,
  PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS,
} from "@auction/persistence/interfaces";
import { gbpAmountToPence, gbpPenceToMajorString } from "./decimal-money.js";
import type { IDomainEventSinkPort } from "./domain-event-sink-port.js";
import type { IPayoutAdjustmentPort } from "./payout-adjustment-port.js";
import { settleStaffRefundInTransaction } from "./staff-refund-settlement.js";

/** The reason kept on a queued refund that cannot be recorded. */
const notRecordableReason = (kind: string) => `refund_not_recordable:${kind}`;

export class PaymentRefundReconcileService {
  constructor(
    private readonly transactionRunner: ITransactionRunner,
    private readonly payments: IPaymentWriteRepository,
    private readonly payoutAdjustments: IPayoutAdjustmentPort | null,
    private readonly publisher: IDomainEventSinkPort,
    private readonly repo: IPaymentRefundReconcileRepository,
    private readonly paymentRefunds: IPaymentRefundLedger,
  ) {}

  async enqueue(input: {
    paymentId: string;
    stripeRefundId: string | null;
    adminUserId: string | null;
    payload: PaymentRefundReconcilePayload;
  }): Promise<void> {
    await this.repo.enqueue(input);
  }

  /**
   * A refund Stripe has made that the payment's record cannot take (it would go above what was
   * captured, another currency is on the record, or the payment is not in a state a refund applies
   * to). Replaying it cannot change that, so the row is written already stopped, with the reason
   * and the attempts at their limit, exactly as the replay leaves one: it is no longer pending
   * and it stays in the list finance works from. It is one write on the row of this payment and
   * refund, so it is never hidden behind a settled row or taken for a pending retry, and no other
   * refund's row is touched.
   */
  async flagNotRecordable(input: {
    paymentId: string;
    stripeRefundId: string | null;
    adminUserId: string | null;
    payload: PaymentRefundReconcilePayload;
    kind: string;
  }): Promise<void> {
    const { kind, ...row } = input;
    await this.repo.flagStopped({ ...row, error: notRecordableReason(kind) });
  }

  /**
   * Records each queued refund through the same settlement as the refund itself, so one cap
   * covers both paths. A refund that is already on the record is simply done. One that cannot be
   * recorded (it would take the payment's refunds above what it captured, or the payment is not
   * in a state a refund applies to) is a case for a person: replaying it changes nothing, so it
   * is taken out of the queue with the reason kept on the row.
   */
  async replayPending(limit = 25): Promise<{ attempted: number; reconciled: number }> {
    const rows = await this.repo.listPending(limit);
    let reconciled = 0;
    for (const row of rows) {
      const attempts = row.attempts + 1;
      try {
        const refundPence = gbpAmountToPence(row.payload.amount);
        // One key per refund (a payment may have several queued); a refund without an id keeps
        // the payment-only key its row has always used.
        const key = row.stripeRefundId
          ? `admin_refund_reconcile:${row.paymentId}:${row.stripeRefundId}`
          : `admin_refund_reconcile:${row.paymentId}`;
        const outcome = await this.transactionRunner.runInTransaction(async (tx) => {
          // Keyed like the payout line below. The first attempt, whose transaction rolled back
          // (that is why this row is queued), recorded nothing under any key.
          const settled = await settleStaffRefundInTransaction(
            { payments: this.payments, paymentRefunds: this.paymentRefunds },
            tx,
            {
              paymentId: row.paymentId,
              stripeRefundId: row.stripeRefundId,
              idempotencyKey: key,
              requestedPence: refundPence,
            },
          );
          if (settled.kind !== "recorded") return settled;
          if (this.payoutAdjustments && row.payload.sellerLegalEntityId) {
            await this.payoutAdjustments.addPaymentLineToOpenPayoutOrCreateClawback({
              legalEntityId: row.payload.sellerLegalEntityId,
              paymentId: row.paymentId,
              amount: `-${gbpPenceToMajorString(refundPence)}`,
              kind: "refund",
              sourceEventId: key,
              note: `Admin refund reconcile: ${row.paymentId}`,
              tx,
            });
          }
          await this.publisher.withTx(tx).publish({
            aggregateType: "payment",
            aggregateId: row.paymentId,
            eventType: "payment.refunded",
            payload: {
              amount: row.payload.amount,
              currency: "GBP",
              sellerLegalEntityId: row.payload.sellerLegalEntityId,
              via: row.payload.via,
              stripeRefundId: row.stripeRefundId,
              reconciled: true,
            },
            actorUserId: row.adminUserId,
            actingLegalEntityId: row.payload.sellerLegalEntityId,
          });
          return settled;
        });
        if (outcome.kind === "recorded" || outcome.kind === "already_recorded") {
          await this.repo.markReconciled(row.id);
          reconciled += 1;
        } else {
          await this.repo.markFailed(
            row.id,
            notRecordableReason(outcome.kind),
            PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS,
          );
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await this.repo.markFailed(row.id, msg, attempts);
      }
    }
    return { attempted: rows.length, reconciled };
  }
}
