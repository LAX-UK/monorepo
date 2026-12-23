import type { Database } from "@auction/db";
import type { ManualReviewReason, UnappliedMoneyReason } from "@auction/domain";
import type { PaymentRecord } from "@auction/persistence/interfaces";
import type Stripe from "stripe";
import { gbpAmountToPence } from "../../lib/decimal-money.js";
import { tryClaimProcessedStripeEvent } from "../../lib/stripe-processed-event.js";
import { recordMoneyPathEvent } from "../../middleware/metrics.js";
import { captureBlockForPayment } from "../payment/payment-capture-block.js";
import { runAfterCapture } from "../payment/run-after-capture.js";
import { chargeIdFromPaymentIntent } from "../stripe/stripe-charge-id.js";
import type { IPaymentIntentWebhookHandler } from "./payment-intent-webhook-handler.js";
import type { StripePaymentWebhookDeps } from "./payment-webhook-lookup.js";
import {
  PAYMENT_WEBHOOK_EVENT_SOURCE,
  type PaymentWebhookResult,
} from "./payment-webhook-types.js";

/** True when this intent is the money already recorded against the paid invoice (a replay). */
function isRecordedMoney(row: PaymentRecord, paymentIntentId: string, chargeId: string | null) {
  if (row.stripePaymentIntentId && row.stripePaymentIntentId === paymentIntentId) return true;
  return Boolean(chargeId && row.stripeChargeId && row.stripeChargeId === chargeId);
}

/** The charge's id when Stripe sent the intent's latest charge as one, or null. */
function latestChargeId(paymentIntent: Stripe.PaymentIntent): string | null {
  const charge = paymentIntent.latest_charge;
  if (!charge) return null;
  return typeof charge === "string" ? charge : charge.id;
}

/** Invoices are raised in pounds; an intent in any other currency cannot settle one. */
function isInvoiceCurrency(currency: string | undefined): boolean {
  return currency?.toLowerCase() === "gbp";
}

export class PaymentIntentSucceededHandler implements IPaymentIntentWebhookHandler {
  constructor(private readonly deps: StripePaymentWebhookDeps) {}

  async handle(
    event: Stripe.Event,
    paymentIntent: Stripe.PaymentIntent,
  ): Promise<PaymentWebhookResult> {
    const paymentId = paymentIntent.metadata?.paymentId;
    if (!paymentId) {
      return { processed: true, action: "skipped", reason: "missing_payment_id_metadata" };
    }

    // Read outside the transaction only to ask the account gate (a slow call). Every decision
    // about the money is made on the row read again under its lock, inside the transaction.
    const unlockedRow = await this.deps.payments.findById(paymentId);
    if (!unlockedRow) {
      recordMoneyPathEvent("stripe_payment_webhook_payment_not_found");
      return { processed: false, action: "skipped", reason: "payment_not_found" };
    }

    const chargeId = chargeIdFromPaymentIntent(paymentIntent);
    const hold = await this.holdReason(unlockedRow);
    // Read from Stripe here, never inside the transaction, and only when this money may well end
    // up unapplied (the plain capture of a matching payment never needs it): what the charge
    // already shows as refunded, for a refund whose webhook came before this one.
    const refunded = this.mayBeUnapplied(unlockedRow, paymentIntent)
      ? await this.refundedOnCharge(paymentIntent)
      : null;

    let afterCommit: (() => Promise<void>) | undefined;
    const result = await this.deps.transactionRunner.runInTransaction<PaymentWebhookResult>(
      async (tx) => {
        afterCommit = undefined;
        const { claimed } = await tryClaimProcessedStripeEvent(
          tx,
          event.id,
          PAYMENT_WEBHOOK_EVENT_SOURCE,
        );
        if (!claimed) {
          return { processed: false, action: "skipped", reason: "duplicate_event" };
        }

        // One succeeded event for this invoice at a time: a second one (another checkout, "Pay
        // several") waits here until the first commits, then sees the invoice as it then is.
        const paymentRow = await this.lockedPayment(tx, paymentId);
        if (!paymentRow) {
          recordMoneyPathEvent("stripe_payment_webhook_payment_not_found");
          return { processed: false, action: "skipped", reason: "payment_not_found" };
        }
        const expectedPence = gbpAmountToPence(paymentRow.amount);

        // Money that does not match the frozen invoice total, or is not in the invoice currency,
        // is never captured against it.
        if (paymentIntent.amount !== expectedPence || !isInvoiceCurrency(paymentIntent.currency)) {
          recordMoneyPathEvent("payment_intent_amount_mismatch");
          return this.unapplied(
            tx,
            paymentRow,
            paymentIntent,
            chargeId,
            refunded,
            "amount_mismatch",
          );
        }

        if (paymentRow.status === "cancelled" || paymentRow.status === "refunded") {
          recordMoneyPathEvent("stripe_succeeded_for_terminal_payment");
          console.error(
            JSON.stringify({
              msg: "stripe_succeeded_for_terminal_payment",
              paymentId,
              lotId: paymentRow.lotId,
              statusBefore: paymentRow.status,
              stripePaymentIntentId: paymentIntent.id,
              stripeChargeId: chargeId,
            }),
          );
          // A cancelled invoice keeps its own inbox item, where finance reinstates or refunds it.
          await this.deps.domainEventSink.withTx(tx).publish({
            aggregateType: "payment",
            aggregateId: paymentId,
            eventType: "payment.capture_blocked_terminal_status",
            payload: {
              paymentId,
              lotId: paymentRow.lotId,
              buyerUserId: paymentRow.paidByUserId ?? paymentRow.buyerId ?? null,
              statusBefore: paymentRow.status,
              stripePaymentIntentId: paymentIntent.id,
              stripeChargeId: chargeId,
              amountCents: expectedPence,
            },
            actorUserId: null,
            actingLegalEntityId: paymentRow.buyerLegalEntityId ?? null,
          });
          await this.unapplied(
            tx,
            paymentRow,
            paymentIntent,
            chargeId,
            refunded,
            paymentRow.status === "refunded" ? "invoice_refunded" : "invoice_cancelled",
          );
          return {
            processed: true,
            action: "payment_intent_succeeded_terminal_blocked",
            reason: "payment_terminal_status",
          };
        }

        if (
          paymentRow.status === "captured" &&
          !isRecordedMoney(paymentRow, paymentIntent.id, chargeId)
        ) {
          // Paid twice: a renewed checkout, or a single checkout and a "Pay several" both paid.
          recordMoneyPathEvent("payment_paid_twice");
          return this.unapplied(
            tx,
            paymentRow,
            paymentIntent,
            chargeId,
            refunded,
            "invoice_already_paid",
          );
        }

        if (hold && (paymentRow.status === "pending" || paymentRow.status === "authorized")) {
          return this.toManualReview(tx, paymentRow, paymentIntent.id, chargeId, hold);
        }

        // The webhook never captures an invoice in manual review: finance releases it, or
        // captures it ("Capture and process"). This holds even when the intent is already written
        // on the row, as a checkout writes it when it opens, before any money exists. The money is
        // kept with the invoice, or recorded as unapplied when the invoice holds another intent's
        // money.
        if (paymentRow.status === "requires_manual_review") {
          recordMoneyPathEvent("stripe_succeeded_for_invoice_in_manual_review");
          if (
            paymentRow.stripePaymentIntentId &&
            paymentRow.stripePaymentIntentId !== paymentIntent.id
          ) {
            return this.unapplied(
              tx,
              paymentRow,
              paymentIntent,
              chargeId,
              refunded,
              "invoice_already_paid",
            );
          }
          if (
            paymentRow.stripeChargeId &&
            isRecordedMoney(paymentRow, paymentIntent.id, chargeId)
          ) {
            // A replay of money the review invoice already holds: nothing to do.
            return { processed: true, action: "payment_intent_succeeded_held" };
          }
          return this.toManualReview(
            tx,
            paymentRow,
            paymentIntent.id,
            chargeId,
            hold ?? "finance_release_required",
          );
        }

        const captured = await this.deps.paymentCapture.capture({
          paymentId,
          via: "stripe_checkout_webhook",
          stripeChargeId: chargeId,
          stripePaymentIntentId: paymentIntent.id,
          requireApply: true,
          tx,
        });
        if (!captured.captured) {
          // Nothing was applied. Money already recorded against the invoice is a replay; any
          // other money has been taken and must not vanish without a trace.
          return this.unappliedWhenNotCaptured(tx, paymentRow, paymentIntent, chargeId, refunded);
        }
        afterCommit = captured.afterCommit;

        return { processed: true, action: "payment_intent_succeeded" };
      },
    );
    // Receipts, fulfilment, accounting and closing the invoice's other checkouts only once the
    // capture is committed, never against a transaction that could still roll back.
    await runAfterCapture(afterCommit, { paymentId }, this.deps.errorReporter);
    return result;
  }

  /**
   * Whether the money may be recorded as unapplied: it is not the plain capture of a matching
   * intent for an invoice that can still take it. Judged on the unlocked row; a status that moves
   * before the lock is the rare case, and the re-invoice asks Stripe again before it applies money.
   */
  private mayBeUnapplied(row: PaymentRecord, paymentIntent: Stripe.PaymentIntent): boolean {
    return (
      paymentIntent.amount !== gbpAmountToPence(row.amount) ||
      !isInvoiceCurrency(paymentIntent.currency) ||
      (row.status !== "pending" && row.status !== "authorized")
    );
  }

  /**
   * What the intent's latest charge shows as refunded. An expanded charge is read as sent; live
   * webhooks send only the id, so the charge is retrieved. Null when the intent has no charge or
   * no way to ask Stripe. A failed read fails the webhook, which Stripe retries.
   */
  private async refundedOnCharge(
    paymentIntent: Stripe.PaymentIntent,
  ): Promise<{ amountRefundedPence: number } | null> {
    const sent = paymentIntent.latest_charge;
    if (sent && typeof sent !== "string") return { amountRefundedPence: sent.amount_refunded ?? 0 };
    const id = latestChargeId(paymentIntent);
    if (!id || !this.deps.chargeRefunds) return null;
    const charge = await this.deps.chargeRefunds.retrieveCharge(id);
    return { amountRefundedPence: charge.amount_refunded ?? 0 };
  }

  /** Locks the invoice (the row every refund and capture also locks) and reads it as it now is. */
  private async lockedPayment(tx: Database, paymentId: string): Promise<PaymentRecord | null> {
    if (!(await this.deps.paymentRefunds.lockPaymentInTransaction(tx, paymentId))) return null;
    return this.deps.payments.findByIdInTransaction(tx, paymentId);
  }

  /** The capture applied nothing: say why, unless this is the money the invoice already holds. */
  private async unappliedWhenNotCaptured(
    tx: Database,
    row: PaymentRecord,
    paymentIntent: Stripe.PaymentIntent,
    chargeId: string | null,
    refunded: { amountRefundedPence: number } | null,
  ): Promise<PaymentWebhookResult> {
    // The row is locked by this transaction and nothing was applied, so it is as it was read.
    const current = row;
    if (isRecordedMoney(current, paymentIntent.id, chargeId)) {
      return { processed: true, action: "payment_intent_succeeded" };
    }
    recordMoneyPathEvent("payment_capture_not_applied_money_unrecorded");
    const reason: UnappliedMoneyReason =
      current.status === "refunded"
        ? "invoice_refunded"
        : current.status === "cancelled"
          ? "invoice_cancelled"
          : "invoice_already_paid";
    return this.unapplied(tx, current, paymentIntent, chargeId, refunded, reason);
  }

  /**
   * Why this account may not be paid for now (identity, organisation review, closed, AML hold), or null.
   * Read before the money is applied; a failed read fails the webhook so Stripe retries.
   */
  private async holdReason(row: PaymentRecord): Promise<ManualReviewReason | null> {
    if (!this.deps.paymentEligibility) {
      // Fail closed where payments are live: with no gate nobody can say the account may pay.
      return this.deps.paymentEligibilityRequired === true ? "finance_release_required" : null;
    }
    const block = await captureBlockForPayment(this.deps.paymentEligibility, row);
    if (block?.kind === "held") return block.reason;
    // A closed account's money is never captured either; finance refunds or applies it.
    if (block?.kind === "refused") return "finance_release_required";
    return null;
  }

  /**
   * Money for an account that cannot pay yet: kept with the invoice in manual review, never
   * captured. Finance captures it once the account can pay ("Capture and process"), or refunds it.
   */
  private async toManualReview(
    tx: Database,
    row: PaymentRecord,
    paymentIntentId: string,
    chargeId: string | null,
    reason: ManualReviewReason,
  ): Promise<PaymentWebhookResult> {
    const moved = await this.deps.payments.applyHeldMoneyInTransaction(tx, row.id, {
      stripePaymentIntentId: paymentIntentId,
      stripeChargeId: chargeId,
    });
    if (!moved) throw new Error("held_money_not_applied");
    recordMoneyPathEvent("payment_held_money_to_manual_review");
    await this.deps.domainEventSink.withTx(tx).publish({
      aggregateType: "payment",
      aggregateId: row.id,
      eventType: "payment.requires_manual_review",
      payload: {
        paymentId: row.id,
        lotId: row.lotId,
        buyerUserId: row.paidByUserId ?? row.buyerId ?? null,
        buyerLegalEntityId: row.buyerLegalEntityId ?? null,
        sellerLegalEntityId: row.sellerLegalEntityId ?? null,
        amount: row.amount,
        currency: "GBP",
        reason,
      },
      actorUserId: null,
      actingLegalEntityId: row.buyerLegalEntityId ?? null,
    });
    return { processed: true, action: "payment_intent_succeeded_held", reason };
  }

  private async unapplied(
    tx: Database,
    row: PaymentRecord,
    paymentIntent: Stripe.PaymentIntent,
    chargeId: string | null,
    refunded: { amountRefundedPence: number } | null,
    reason: UnappliedMoneyReason,
  ): Promise<PaymentWebhookResult> {
    // `refunded` is what the charge showed when read before the transaction: a refund whose
    // webhook came first. A whole one closes the task as it opens; a part one is marked on it.
    await this.deps.unappliedMoney.record(
      tx,
      {
        reason,
        paymentId: row.id,
        paymentGroupId: row.paymentGroupId ?? null,
        stripePaymentIntentId: paymentIntent.id,
        stripeChargeId: chargeId,
        stripeCustomerId: null,
        amountCents: paymentIntent.amount_received || paymentIntent.amount,
        currency: paymentIntent.currency,
      },
      row.buyerLegalEntityId ?? null,
      ...(refunded ? [refunded] : []),
    );
    return { processed: true, action: "unapplied_money_recorded", reason };
  }
}
