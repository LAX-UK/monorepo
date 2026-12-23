import type { Database } from "@auction/db";
import type { ITransactionRunner } from "@auction/persistence/interfaces";
import type { ILegalEntityNotificationRecipientReader } from "@auction/persistence/interfaces";
import type { ILotFulfilmentPaymentHook } from "@auction/persistence/interfaces";
import type { IPaymentWriteRepository, PaymentRecord } from "@auction/persistence/interfaces";
import type { ILotRepository, IUserRepository } from "@auction/persistence/interfaces";
import { gbpAmountToPence } from "../../lib/decimal-money.js";
import { PaymentCaptureNotAppliedError } from "../../lib/errors.js";
import { recordMoneyPathEvent } from "../../middleware/metrics.js";
import type { IXeroPaymentRecorder } from "../accounting/xero-payment-recorder.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { ICheckoutCleanupAfterCapture } from "../interfaces/checkout-cleanup.js";
import type { IErrorReporter } from "../interfaces/error-handling.js";
import type {
  CaptureInTransactionInput,
  CaptureInTransactionResult,
  CapturePaymentInput,
  CapturePaymentResult,
  IPaymentCaptureInTransaction,
  IPaymentCaptureService,
} from "../interfaces/payment-capture.js";
import type { IServerConversions } from "../interfaces/server-conversions.js";
import { containConversion } from "../marketing/contain-conversion.js";
import type { NotificationDispatcher } from "../notification.dispatcher.js";
import type { NotificationFactory } from "../notification.factory.js";
import { chargeIdFromPaymentIntent } from "../stripe/stripe-charge-id.js";
import type { IStripePaymentGateway } from "../stripe/stripe-payment-gateway.js";
import { dispatchPaymentReceived } from "./dispatch-payment-received.js";
import { runAfterCapture } from "./run-after-capture.js";
import type { IUnappliedMoneyRecorder } from "./unapplied-money.recorder.js";

const XERO_CAPTURE_VIAS: CapturePaymentInput["via"][] = [
  "stripe_checkout_webhook",
  "stripe_payment_intent",
  "admin_manual",
];

const NOTHING_AFTER_COMMIT = async () => {};

export class PaymentCaptureService implements IPaymentCaptureService, IPaymentCaptureInTransaction {
  constructor(
    private readonly transactionRunner: ITransactionRunner,
    private readonly payments: IPaymentWriteRepository,
    private readonly lots: ILotRepository,
    private readonly users: IUserRepository,
    private readonly domainEventSink: IDomainEventSink,
    private readonly notificationDispatcher: NotificationDispatcher | null,
    private readonly notificationFactory: NotificationFactory,
    private readonly legalEntityNotificationRecipients: ILegalEntityNotificationRecipientReader | null,
    private readonly lotFulfilmentHooks: ILotFulfilmentPaymentHook | null,
    private readonly xeroPaymentRecorder: IXeroPaymentRecorder | null = null,
    private readonly stripePayments: IStripePaymentGateway | null = null,
    /** Closes a "paid, not recorded" finance task once this capture records that money. */
    private readonly unappliedMoney: Pick<IUnappliedMoneyRecorder, "resolveApplied"> | null = null,
    /** Closes the invoice's other open checkouts once it is paid, so it cannot be paid twice. */
    private readonly checkoutCleanup: ICheckoutCleanupAfterCapture | null = null,
    /** Receives a failed follow-up step, so it never undoes or hides a committed capture. */
    private readonly errorReporter: IErrorReporter | undefined = undefined,
    /** Sends the Purchase to marketing when a person agreed to it; this service passes facts only. */
    private readonly serverConversions: IServerConversions | null = null,
  ) {}

  async capture(input: CapturePaymentInput): Promise<CapturePaymentResult> {
    // In the caller's transaction the payment is read there, so one that transaction created (a
    // new invoice's payment, not committed yet) is seen as it is.
    const p = input.tx
      ? await this.payments.findByIdInTransaction(input.tx, input.paymentId)
      : await this.payments.findById(input.paymentId);
    if (!p || p.status === "captured" || p.status === "refunded" || p.status === "cancelled") {
      return { captured: false };
    }

    const resolvedChargeId = await this.resolveStripeChargeId(p, input);
    let result: CaptureInTransactionResult = { captured: false, afterCommit: NOTHING_AFTER_COMMIT };
    const apply = async (tx: Database) => {
      result = await this.applyCapture(p, input, resolvedChargeId, tx, "each");
    };

    if (input.tx) {
      await apply(input.tx);
    } else {
      await this.transactionRunner.runInTransaction(apply);
    }

    if (!result.captured) {
      if (input.requireApply) {
        const current = await this.payments.findById(input.paymentId);
        if (current?.status === "captured") {
          return { captured: false };
        }
        throw new PaymentCaptureNotAppliedError(input.paymentId, current?.status ?? "unknown");
      }
      return { captured: false };
    }

    // In the caller's transaction nothing is committed yet: the caller runs this once it commits.
    if (input.tx) return { captured: true, afterCommit: result.afterCommit };
    // The money is committed: a failing receipt or accounting step is reported, never thrown, so
    // no caller treats a recorded capture as a failed one.
    await runAfterCapture(result.afterCommit, { paymentId: input.paymentId }, this.errorReporter);
    return { captured: true };
  }

  async captureInTransaction(
    input: CaptureInTransactionInput,
  ): Promise<CaptureInTransactionResult> {
    const p = await this.payments.findByIdInTransaction(input.tx, input.paymentId);
    if (!p || p.status === "captured" || p.status === "refunded" || p.status === "cancelled") {
      return { captured: false, afterCommit: NOTHING_AFTER_COMMIT };
    }
    const resolvedChargeId = await this.resolveStripeChargeId(p, input);
    return this.applyCapture(p, input, resolvedChargeId, input.tx, input.buyerReceipt);
  }

  /** Marks the payment captured in `tx`; what follows a capture is returned, not run. */
  private async applyCapture(
    p: PaymentRecord,
    input: Pick<CapturePaymentInput, "paymentId" | "via" | "stripePaymentIntentId" | "actorUserId">,
    resolvedChargeId: string | null,
    tx: Database,
    buyerReceipt: CaptureInTransactionInput["buyerReceipt"],
  ): Promise<CaptureInTransactionResult> {
    const buyerId = p.paidByUserId ?? p.buyerId ?? null;
    const buyer = buyerId ? await this.users.findById(buyerId) : null;
    const captureFromManualReview = p.status === "requires_manual_review";

    const captureOpts: { stripeChargeId?: string | null; stripePaymentIntentId?: string | null } =
      {};
    if (resolvedChargeId) {
      captureOpts.stripeChargeId = resolvedChargeId;
    }
    // A checkout-paid card invoice has no payment intent on its row until now; without it the
    // row could only be matched to Stripe by its charge. A recorded one is kept as it is.
    if (input.stripePaymentIntentId && !p.stripePaymentIntentId) {
      captureOpts.stripePaymentIntentId = input.stripePaymentIntentId;
    }
    const captured = await this.payments.applyCapturedInTransaction(
      tx,
      input.paymentId,
      captureOpts,
    );
    if (!captured) return { captured: false, afterCommit: NOTHING_AFTER_COMMIT };
    await this.unappliedMoney?.resolveApplied(tx, {
      paymentIntentId: input.stripePaymentIntentId ?? p.stripePaymentIntentId ?? null,
      chargeId: resolvedChargeId,
    });
    await this.domainEventSink.withTx(tx).publish({
      aggregateType: "payment",
      aggregateId: input.paymentId,
      eventType: "payment.captured",
      payload: {
        paymentId: p.id,
        lotId: p.lotId,
        userId: buyerId,
        amountCents: gbpAmountToPence(p.amount),
        capturedAt: new Date().toISOString(),
        stripeIntentId: input.stripePaymentIntentId ?? p.stripePaymentIntentId,
        stripeChargeId: resolvedChargeId ?? null,
        via: input.via,
        buyerName: buyer?.name ?? null,
        buyerEmail: buyer?.email ?? null,
      },
      actorUserId: input.actorUserId ?? null,
      actingLegalEntityId: p.sellerLegalEntityId ?? null,
    });
    const conversions = this.serverConversions;
    const enqueueConversion = await containConversion(
      "Purchase",
      conversions &&
        (() =>
          conversions.purchaseCaptured(
            {
              paymentId: p.id,
              paymentGroupId: p.paymentGroupId ?? null,
              lotId: p.lotId,
              valueMinor: gbpAmountToPence(p.amount),
              currency: "GBP",
            },
            tx,
          )),
    );

    const afterCommit = async () => {
      try {
        const after = (await this.payments.findById(input.paymentId)) ?? p;
        await dispatchPaymentReceived({
          payment: after,
          lots: this.lots,
          lotFulfilmentHooks: this.lotFulfilmentHooks,
          notificationDispatcher: this.notificationDispatcher,
          notificationFactory: this.notificationFactory,
          legalEntityNotificationRecipients: this.legalEntityNotificationRecipients,
          notifyBuyer: buyerReceipt === "each",
        });

        recordMoneyPathEvent(`payment_capture_via_${input.via}`);
        if (captureFromManualReview) {
          recordMoneyPathEvent("payment_capture_from_manual_review_reconciliation");
        }

        if (XERO_CAPTURE_VIAS.includes(input.via) && this.xeroPaymentRecorder) {
          const xeroResult = await this.xeroPaymentRecorder.recordStripeCapture(
            input.paymentId,
            after.amount,
          );
          if (!xeroResult.ok) {
            recordMoneyPathEvent("xero_payment_record_failed");
          }
        }
        // Last, so the receipt and fulfilment never wait on marketing. Never throws.
        await enqueueConversion?.();
      } finally {
        // After the receipt and fulfilment, so a slow or failing Stripe call never delays them.
        // Never throws: a failure is reported by the cleanup and must not undo the capture.
        await this.checkoutCleanup?.closeAfterCapture(
          input.paymentId,
          input.stripePaymentIntentId ?? p.stripePaymentIntentId ?? null,
        );
      }
    };
    return { captured: true, afterCommit };
  }

  private async resolveStripeChargeId(
    payment: PaymentRecord,
    input: Pick<CapturePaymentInput, "stripeChargeId" | "stripePaymentIntentId">,
  ): Promise<string | null> {
    const fromInput = input.stripeChargeId ?? payment.stripeChargeId ?? null;
    if (fromInput) return fromInput;

    const piId = input.stripePaymentIntentId ?? payment.stripePaymentIntentId;
    if (!piId || !this.stripePayments?.isConfigured()) {
      return null;
    }

    try {
      const pi = await this.stripePayments.retrievePaymentIntent(piId);
      const fromPi = chargeIdFromPaymentIntent(pi);
      if (fromPi) return fromPi;
    } catch {
      // Fall through to charge search.
    }

    return this.stripePayments.findChargeIdForPayment(payment.id);
  }
}
