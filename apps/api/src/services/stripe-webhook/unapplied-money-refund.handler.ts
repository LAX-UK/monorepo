import type {
  IPaymentRefundLedger,
  ITransactionRunner,
  IUnappliedMoneyReader,
} from "@auction/persistence/interfaces";
import type Stripe from "stripe";
import { tryClaimProcessedStripeEvent } from "../../lib/stripe-processed-event.js";
import type { IUnappliedMoneyRecorder } from "../payment/unapplied-money.recorder.js";
import type { IChargeRefundsReader } from "../stripe/stripe-charge-refunds.js";
import { chargeRefundTotals } from "../stripe/stripe-refund-status.js";
import {
  PAYMENT_WEBHOOK_EVENT_SOURCE,
  type PaymentWebhookResult,
} from "./payment-webhook-types.js";

/**
 * A refund of money we never applied (a second payment, money on a closed invoice) is finance
 * returning that money. It must not touch the invoice it names: that invoice is paid by other
 * money, and treating the refund as its refund would claw back the seller's payout.
 */
export class UnappliedMoneyRefundHandler {
  constructor(
    private readonly deps: {
      transactionRunner: ITransactionRunner;
      reader: Pick<
        IUnappliedMoneyReader,
        "listOpenByChargeId" | "isChargeOfPaidInvoice" | "wasEverUnapplied" | "lockKey"
      >;
      /** The payment lock every refund and the re-invoice take; held here in the same order. */
      paymentRefunds: Pick<IPaymentRefundLedger, "lockPaymentInTransaction">;
      recorder: Pick<IUnappliedMoneyRecorder, "resolveRefundedCharge">;
      /** Stripe's refunds for the charge: only succeeded ones count as money returned. */
      chargeRefunds: Pick<IChargeRefundsReader, "listChargeRefunds">;
    },
  ) {}

  /** Handles the refund when the charge is unapplied money; null when it is an invoice's charge. */
  async handle(event: Stripe.Event, charge: Stripe.Charge): Promise<PaymentWebhookResult | null> {
    const paymentIntentId =
      typeof charge.payment_intent === "string"
        ? charge.payment_intent
        : (charge.payment_intent?.id ?? null);
    // The charge pays an invoice (a task raised before the payment was recorded, then closed by
    // the capture): this is that invoice's refund, with its handling and clawback. Matched by
    // intent too when the invoice recorded no charge, as wide as the unapplied match below.
    if (await this.deps.reader.isChargeOfPaidInvoice({ chargeId: charge.id, paymentIntentId })) {
      return null;
    }
    // Any other charge ever reported as unapplied money, open or closed, is never an invoice's
    // own money: its refund never touches an invoice or a seller's payout.
    if (!(await this.deps.reader.wasEverUnapplied({ chargeId: charge.id, paymentIntentId }))) {
      return null;
    }
    // A pending refund can still fail: the finance task is closed only once the money went back.
    const { countedPence } = chargeRefundTotals(
      await this.deps.chargeRefunds.listChargeRefunds(charge.id),
    );
    // The tasks that hold this money, read before locking only to know which locks to take. A
    // re-invoice that applies the money holds these same locks until it commits, so it is either
    // finished or waiting for us once they are ours.
    const open = await this.deps.reader.listOpenByChargeId(charge.id);
    return this.deps.transactionRunner.runInTransaction(async (tx) => {
      // The re-invoice's lock order: the payment the money was taken on, then the task's key. A
      // re-invoice already past those locks has committed by the time we hold them.
      for (const task of open) {
        if (task.paymentId)
          await this.deps.paymentRefunds.lockPaymentInTransaction(tx, task.paymentId);
        await this.deps.reader.lockKey(tx, task.dedupeKey);
      }
      // Asked again under the locks: the money may have been applied to a new invoice meanwhile.
      // It is then that invoice's money, and its refund is recorded, with the seller's clawback,
      // by the single-invoice path.
      if (
        await this.deps.reader.isChargeOfPaidInvoice({ chargeId: charge.id, paymentIntentId }, tx)
      ) {
        return null;
      }
      const { claimed } = await tryClaimProcessedStripeEvent(
        tx,
        event.id,
        PAYMENT_WEBHOOK_EVENT_SOURCE,
      );
      if (!claimed) return { processed: false, action: "skipped", reason: "duplicate_event" };
      const fullyRefunded = countedPence >= (charge.amount ?? 0);
      if (fullyRefunded) await this.deps.recorder.resolveRefundedCharge(tx, charge.id);
      return {
        processed: true,
        action: "unapplied_money_refunded",
        reason: fullyRefunded ? "refunded_in_full" : "refunded_in_part",
      };
    });
  }
}
