import type { IStalePaymentMaintenance } from "@auction/finance-cron-app";
import {
  CapturingLatePaymentRecorder,
  type IHeldInvoiceCheckouts,
  type ILateCaptureGate,
  type IUnappliedMoneyRecorder,
  StalePaymentStore,
  StripeCheckoutCloser,
  UnpayableInvoiceCheckouts,
  expireStalePayments,
} from "@auction/finance-runtime";
import type {
  IPaymentCheckoutSessionStore,
  IPaymentWriteRepository,
  IStalePaymentCanceller,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type { IStripeClientFactory } from "../lib/stripe-client.js";
import { recordMoneyPathEvent } from "../middleware/metrics.js";
import type { IDomainEventSink } from "../services/domain-event-sink.js";
import type { IPaymentCaptureService } from "../services/interfaces/payment-capture.js";

/** The API runs the shared expiry job with Stripe and the webhook's own capture path. */
export function createStalePaymentExpiry(input: {
  payments: IPaymentWriteRepository;
  checkoutSessions: IPaymentCheckoutSessionStore;
  canceller: IStalePaymentCanceller;
  /** On a deployment that takes payments, an unreachable Stripe never counts as "no money". */
  stripeExpected: boolean;
  transactionRunner: ITransactionRunner;
  stripeClientFactory: IStripeClientFactory;
  paymentCapture: IPaymentCaptureService;
  /** The shared capture gate: late money for a blocked invoice goes to manual review. */
  lateCaptureGate: ILateCaptureGate;
  unappliedMoney: Pick<IUnappliedMoneyRecorder, "record">;
  events: IDomainEventSink;
  /** Closes held invoices' checkouts; run with every expiry pass (idempotent). */
  heldCheckouts: IHeldInvoiceCheckouts;
}): IStalePaymentMaintenance {
  const payments = new StalePaymentStore(
    input.payments,
    input.checkoutSessions,
    input.canceller,
    input.transactionRunner,
  );
  const provider = new StripeCheckoutCloser(input.stripeClientFactory, {
    stripeExpected: input.stripeExpected,
  });
  // Retries the checkout close of invoices that can no longer be paid on their own.
  const unpayableCheckouts = new UnpayableInvoiceCheckouts({
    payments,
    sessions: input.checkoutSessions,
    provider,
    listUnpayableWithUnclosedCheckout: (openedSince, limit) =>
      input.canceller.listUnpayableWithUnclosedCheckout(openedSince, limit),
  });
  const deps = {
    payments,
    provider,
    latePayments: new CapturingLatePaymentRecorder(
      input.paymentCapture,
      input.unappliedMoney,
      input.transactionRunner,
      input.lateCaptureGate,
    ),
    events: {
      publishCancelled: async (event: {
        paymentId: string;
        lotId: string;
        buyerUserId: string;
        reason: string;
      }) => {
        await input.events.publish({
          aggregateType: "payment",
          aggregateId: event.paymentId,
          eventType: "payment.cancelled",
          payload: { lotId: event.lotId, buyerUserId: event.buyerUserId, reason: event.reason },
          actorUserId: null,
          actingLegalEntityId: null,
        });
      },
    },
    metrics: { record: recordMoneyPathEvent },
  };
  return {
    async expireStalePendingPayments(pendingMaxAgeDays, authorizedMaxAgeDays) {
      const report = await expireStalePayments(
        deps,
        pendingMaxAgeDays,
        authorizedMaxAgeDays ?? pendingMaxAgeDays * 2,
      );
      console.info(JSON.stringify({ msg: "stale_payment_expiry", ...report }));
      const held = await input.heldCheckouts.sweep();
      console.info(JSON.stringify({ msg: "held_invoice_checkouts_closed", ...held }));
      const unpayable = await unpayableCheckouts.sweep();
      console.info(JSON.stringify({ msg: "unpayable_invoice_checkouts_closed", ...unpayable }));
      return report.expired;
    },
  };
}
