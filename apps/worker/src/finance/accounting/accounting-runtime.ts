import type { IProjectorCursorStart } from "../../repositories/drizzle-projector-cursor-start.js";
import type { AccountingCreditNoteRefund } from "./accounting-credit-note-refund.service.js";
import type { AccountingDirectBankRefund } from "./accounting-direct-bank-refund.service.js";
import type { AccountingInvoiceCopy } from "./accounting-invoice-copy.service.js";
import type { AccountingPayoutBillReconcile } from "./accounting-payout-bill-reconcile.service.js";
import type { AccountingProjection } from "./accounting-projection.service.js";
import type { AccountingRemainder } from "./accounting-remainder.service.js";
import type { AccountingSender } from "./accounting-sender.service.js";
import type { AccountingStatusCheck } from "./accounting-status-check.service.js";
import type { AccountingWatch } from "./accounting-watch.service.js";
import type { StripeBooksSync } from "./stripe-books-sync.service.js";
import type { StripeReconciliation } from "./stripe-reconciliation.service.js";

/** What the accounting projector and sender run with; absent when Books is not configured. */
export interface AccountingRuntime {
  readonly projection: AccountingProjection;
  /** Announces payouts that left `scheduled` without a `payout.bill_due` event, so each is billed. */
  readonly payoutBills: AccountingPayoutBillReconcile;
  readonly sender: AccountingSender;
  /** Keeps LAX's copy of each issued invoice's PDF and emails it to the buyer once (not in dry run). */
  readonly invoiceCopy: AccountingInvoiceCopy;
  /** Applies a Shop order payment's unapplied rest to its delivery invoice once that is issued. */
  readonly remainder: AccountingRemainder;
  /** Refunds a refund's credit note from Stripe clearing once it is issued. */
  readonly creditNoteRefund: AccountingCreditNoteRefund;
  /** Records a direct bank refund that staff marked paid, against its credit note, once. */
  readonly directBankRefund: AccountingDirectBankRefund;
  readonly cursorStart: IProjectorCursorStart;
  /** Checks the queue for work waiting too long; run by the accounting-watch cron. */
  readonly watch: AccountingWatch;
  /** The nightly Books status check, run by the accounting-reconcile cron; notices ask it to read one. */
  readonly statusCheck: AccountingStatusCheck;
  /** Daily: Stripe's fees and payouts, read from Stripe and registered for Books once each. */
  readonly stripeSync: StripeBooksSync;
  /** Daily, after the sync: each company's reconciliation report, stored privately. */
  readonly reconciliation: StripeReconciliation;
  /** Wraps a sender tick in its cron monitor check-in (throttled; see `throttledCronMonitor`). */
  readonly senderCheckIn: (tick: () => Promise<void>) => Promise<void>;
}
