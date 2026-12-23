import type {
  IPaymentCheckoutSessionStore,
  UnpayableCheckout,
} from "@auction/persistence/interfaces";
import { type CheckoutCloseOutcome, outcomeOf } from "./held-invoice-checkouts.js";
import type { IPaymentProviderCloser } from "./provider-money-state.js";
import type { IStalePaymentStore } from "./stale-payment-expiry.js";

/**
 * The longest a Stripe Checkout session stays open: Stripe expires every session within 24 hours
 * of opening it, so an older session can no longer be paid and needs no close.
 */
export const CHECKOUT_SESSION_MAX_OPEN_MS = 24 * 60 * 60 * 1000;

export type UnpayableCheckoutSweepReport = {
  /** Invoices listed with a session not yet known closed. */
  checked: number;
} & Record<CheckoutCloseOutcome | "failed", number>;

export type UnpayableInvoiceCheckoutsDeps = {
  payments: Pick<IStalePaymentStore, "findForExpiry" | "databaseNow">;
  sessions: Pick<IPaymentCheckoutSessionStore, "markClosed">;
  provider: IPaymentProviderCloser;
  listUnpayableWithUnclosedCheckout: (
    openedSince: Date,
    limit: number,
  ) => Promise<UnpayableCheckout[]>;
  /** Reports an invoice the sweep had to skip. Defaults to a structured log line. */
  onFailure?: (failure: { paymentId: string; error: unknown }) => void;
};

/** Whether the invoice can still be paid through its own checkout. */
function payableOnItsOwn(current: { status: string; paymentGroupId: string | null }): boolean {
  return (
    (current.status === "pending" || current.status === "authorized") &&
    current.paymentGroupId === null
  );
}

function logFailure(failure: { paymentId: string; error: unknown }): void {
  console.error(
    JSON.stringify({
      msg: "unpayable_checkout_sweep_failed",
      paymentId: failure.paymentId,
      error: failure.error instanceof Error ? failure.error.message : String(failure.error),
    }),
  );
}

/**
 * Closes what Stripe still holds open for an invoice that can no longer be paid through its own
 * checkout: a buyer cancelled it, it went to manual review, or it is now paid through a "Pay
 * several" payment. Those paths close the checkout straight away; this sweep tries again where
 * that close failed, so an old checkout link does not stay payable. Safe to run at any time and
 * as often as needed: an invoice is re-read before anything is closed, closing a closed session
 * does nothing, and a session is marked closed only once Stripe confirms it is no longer open.
 */
export class UnpayableInvoiceCheckouts {
  constructor(private readonly deps: UnpayableInvoiceCheckoutsDeps) {}

  async sweep(limit = 200): Promise<UnpayableCheckoutSweepReport> {
    const report: UnpayableCheckoutSweepReport = {
      checked: 0,
      closed: 0,
      alreadyClosed: 0,
      paid: 0,
      inFlight: 0,
      notClosed: 0,
      failed: 0,
    };
    const onFailure = this.deps.onFailure ?? logFailure;
    const openedSince = new Date(
      (await this.deps.payments.databaseNow()).getTime() - CHECKOUT_SESSION_MAX_OPEN_MS,
    );
    const candidates = await this.deps.listUnpayableWithUnclosedCheckout(openedSince, limit);
    report.checked = candidates.length;
    for (const candidate of candidates) {
      try {
        const outcome = await this.close(candidate);
        if (outcome) report[outcome] += 1;
      } catch (error) {
        report.failed += 1;
        onFailure({ paymentId: candidate.paymentId, error });
      }
    }
    return report;
  }

  private async close(candidate: UnpayableCheckout): Promise<CheckoutCloseOutcome | null> {
    const current = await this.deps.payments.findForExpiry(candidate.paymentId);
    // Payable again (released from its group, or reinstated): its checkouts are its own to keep.
    if (!current || payableOnItsOwn(current)) return null;
    const state = await this.deps.provider.closeAndRead({
      paymentId: candidate.paymentId,
      paymentIntentId: current.stripePaymentIntentId,
      checkoutSessionIds: candidate.checkoutSessionIds,
    });
    // Any answer but "unknown" means Stripe showed every one of these sessions as no longer open.
    if (state.kind !== "unknown") {
      for (const sessionId of candidate.checkoutSessionIds) {
        await this.deps.sessions.markClosed(sessionId);
      }
    }
    return outcomeOf(state);
  }
}
