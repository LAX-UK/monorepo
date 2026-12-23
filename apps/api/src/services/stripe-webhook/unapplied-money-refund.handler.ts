import type { Database } from "@auction/db";
import type {
  IPaymentRefundLedger,
  ITransactionRunner,
  IUnappliedMoneyReader,
  OpenUnappliedMoney,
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
        "listOpenByChargeId" | "listOpen" | "isChargeOfPaidInvoice" | "wasEverUnapplied" | "lockKey"
      >;
      /** The payment lock every refund and the re-invoice take; held here in the same order. */
      paymentRefunds: Pick<IPaymentRefundLedger, "lockPaymentInTransaction">;
      recorder: Pick<IUnappliedMoneyRecorder, "resolveRefundedCharge" | "markRefundSeen">;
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
    // A fast path, asked before any lock is taken (and asked again under the locks below, where
    // the answer is final): the charge pays an invoice (a task raised before the payment was
    // recorded, then closed by the capture): this is that invoice's refund, with its handling and clawback. Matched by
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
    const totals = chargeRefundTotals(await this.deps.chargeRefunds.listChargeRefunds(charge.id));
    // The tasks that hold this money, read before locking only to know which locks to take (the
    // list is read again under them below). A re-invoice that applies the money holds these same
    // locks until it commits, so it is either finished or waiting for us once they are ours.
    let tasks: readonly OpenUnappliedMoney[] = await this.deps.reader.listOpenByChargeId(charge.id);
    // Two attempts: if the tasks read under the locks are not all ones whose locks we hold (one
    // opened since the read above), the first attempt writes nothing and ends, and the second
    // takes the whole set in order. A set still changing after that fails the webhook, which
    // Stripe retries; nothing was claimed or written, so the retry starts clean.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const outcome = await this.deps.transactionRunner.runInTransaction<
        PaymentWebhookResult | null | { kind: "retry"; tasks: readonly OpenUnappliedMoney[] }
      >((tx) => this.handleLocked(tx, event, charge, paymentIntentId, tasks, totals));
      if (outcome === null || !("kind" in outcome)) return outcome;
      tasks = outcome.tasks;
    }
    throw new Error("unapplied_money_tasks_changed_while_locking");
  }

  private async handleLocked(
    tx: Database,
    event: Stripe.Event,
    charge: Stripe.Charge,
    paymentIntentId: string | null,
    tasks: readonly OpenUnappliedMoney[],
    { countedPence, unsettledPence }: { countedPence: number; unsettledPence: number },
  ): Promise<
    PaymentWebhookResult | null | { kind: "retry"; tasks: readonly OpenUnappliedMoney[] }
  > {
    // The one global lock order, shared with the re-invoice (lot, invoice, payments, task keys):
    // every payment the money was taken on, sorted, and only then every task key, sorted. The
    // whole set is collected first and locked in this order, never one lock at a time as tasks
    // turn up: a key locked before a payment a later task needs, or a payment locked after keys,
    // is how two refunds, or a refund and a re-invoice, would wait on each other. A re-invoice
    // already past those locks has committed by the time we hold them.
    const heldPayments = new Set(tasks.flatMap((task) => (task.paymentId ? [task.paymentId] : [])));
    const heldKeys = new Set(tasks.map((task) => task.dedupeKey));
    for (const paymentId of [...heldPayments].sort()) {
      await this.deps.paymentRefunds.lockPaymentInTransaction(tx, paymentId);
    }
    for (const key of [...heldKeys].sort()) await this.deps.reader.lockKey(tx, key);
    // Asked again under the locks: the money may have been applied to a new invoice meanwhile.
    // It is then that invoice's money, and its refund is recorded, with the seller's clawback,
    // by the single-invoice path.
    if (
      await this.deps.reader.isChargeOfPaidInvoice({ chargeId: charge.id, paymentIntentId }, tx)
    ) {
      return null;
    }
    // The tasks of this charge as they are now, read under the held locks: one a capture closed
    // meanwhile is gone. One opened since (its payment webhook was waiting on its key, or on its
    // payment) is not covered by the locks held, and taking them now would break the order, so
    // nothing is written and the whole set is locked again, in order.
    const openNow = await this.deps.reader.listOpen({ chargeId: charge.id, limit: 10 }, tx);
    if (
      openNow.some(
        (task) =>
          !heldKeys.has(task.dedupeKey) || (task.paymentId && !heldPayments.has(task.paymentId)),
      )
    ) {
      return { kind: "retry", tasks: [...tasks, ...openNow] };
    }
    const { claimed } = await tryClaimProcessedStripeEvent(
      tx,
      event.id,
      PAYMENT_WEBHOOK_EVENT_SOURCE,
    );
    if (!claimed) return { processed: false, action: "skipped", reason: "duplicate_event" };
    const fullyRefunded = countedPence >= (charge.amount ?? 0);
    // What the charge's refunds stand at (what went back, what is still pending) is written under
    // each task's key, so a task that stays open is known to be refunded at least in part and is
    // never applied to a new invoice as if it were whole. The latest report counts: one with
    // nothing back and nothing pending (the refund failed) blocks nothing.
    await this.deps.recorder.markRefundSeen(tx, openNow, {
      chargeId: charge.id,
      refundedPence: countedPence,
      unsettledPence,
    });
    if (fullyRefunded) await this.deps.recorder.resolveRefundedCharge(tx, charge.id);
    return {
      processed: true,
      action: "unapplied_money_refunded",
      reason: fullyRefunded ? "refunded_in_full" : "refunded_in_part",
    };
  }
}
