import type { ReinvoiceFacts, ReinvoiceRefusalCode } from "@auction/accounting-domain";
import type { Database } from "@auction/db";

/** The Bid accounting mode credit notes are counted in: the one the switch aims Bid at now. */
export type ReinvoiceBooksMode = "dry_run" | "test_org" | "live";

/**
 * Refusals only the stored rows can give, beside the domain's own: the invoice is not the lot's
 * latest default invoice, the payment it was paid with is not cancelled, the seller terms it was
 * sold on are missing, and the cases of money that reached the cancelled payment late that the
 * design does not let be applied to a new invoice.
 */
export type ReinvoiceStoredRefusalCode =
  | "not_latest_default"
  | "payment_not_cancelled"
  | "terms_missing"
  | "hammer_missing"
  | "payment_record_missing"
  | "late_money_unreadable"
  | "late_money_no_charge"
  | "late_money_not_supported_here"
  | "late_money_more_than_one"
  | "late_money_in_group"
  | "late_money_overpaid"
  | "late_money_part_paid"
  | "late_money_already_recorded"
  | "late_money_booked"
  | "late_money_refunded"
  | "late_money_held";

export type ReinvoiceRepositoryRefusalCode = ReinvoiceRefusalCode | ReinvoiceStoredRefusalCode;

/**
 * Money that reached the cancelled payment after the default (a card or a bank transfer, taken on
 * the payment's checkout and kept as unapplied money), still open as a finance task.
 */
export type ReinvoiceLateMoney = {
  /** The payer of the cancelled payment: whose account and holds the capture gate is asked about. */
  readonly payer: {
    readonly buyerId: string;
    readonly buyerLegalEntityId: string;
  };
  readonly amountPence: number;
  readonly stripePaymentIntentId: string | null;
  readonly stripeChargeId: string | null;
};

/** Everything the staff screen and the action read about an invoice that may be re-invoiced. */
export type ReinvoiceView = {
  readonly facts: ReinvoiceFacts;
  readonly lotId: string;
  readonly lotTitle: string;
  readonly buyerLegalEntityId: string;
  readonly buyerAccountName: string | null;
  /** The credited invoice's number, once Books has numbered it. */
  readonly creditedInvoiceNumber: string | null;
  /**
   * Whether this is the invoice the lot's latest buyer default cancelled. Only that one is
   * re-invoiced: an earlier default's invoice belongs to a sale that was taken up again since.
   */
  readonly latestDefault: boolean;
  /**
   * Late money already received for the cancelled payment, when the design lets it be applied to
   * the new invoice; null when none has arrived (the buyer pays the new invoice themselves).
   */
  readonly lateMoney: ReinvoiceLateMoney | null;
  /** Why received money cannot be applied to a new invoice, when it cannot. */
  readonly lateMoneyRefusal: {
    readonly code: ReinvoiceStoredRefusalCode;
    readonly message: string;
  } | null;
  /** The new invoice, when one already follows. */
  readonly followedBy: { readonly invoiceId: string; readonly number: string | null } | null;
};

export type ReinvoiceInput = {
  readonly creditedInvoiceId: string;
  readonly actorUserId: string;
  /** Why staff raised it, kept with the audit entry. */
  readonly reason: string;
  /** Credit notes are counted in this mode; null when Bid is not aimed at Books at all. */
  readonly booksMode: ReinvoiceBooksMode | null;
  readonly raisedAt: Date;
  /** When the new invoice falls due. */
  readonly dueAt: Date;
  /**
   * Whether late money for this payer is held (an AML hold, sanctions, a closed or unverified
   * account) and so must not be captured. Asked after the locks are taken, only when late money
   * is to be applied; it may throw, which refuses nothing and rolls everything back.
   */
  readonly lateMoneyHeld: (payer: ReinvoiceLateMoney["payer"]) => Promise<boolean>;
};

export type ReinvoiceOutcome =
  | {
      readonly kind: "raised";
      readonly newInvoiceId: string;
      readonly paymentId: string;
      readonly lotId: string;
      readonly totalPence: number;
      /**
       * Set when late money was applied: the capture's follow-up steps (receipt, fulfilment,
       * accounting), to run once the transaction has committed.
       */
      readonly afterCommit?: () => Promise<void>;
    }
  | {
      readonly kind: "refused";
      readonly code: ReinvoiceRepositoryRefusalCode;
      readonly message: string;
    }
  | { readonly kind: "not_found" };

/**
 * Captures the new invoice's payment from money that already reached the cancelled one, inside the
 * caller's transaction and through the same path every capture takes (the `payment.captured` event,
 * the closing of the unapplied-money task, the receipt), so payouts and the books follow as usual.
 */
export interface IReinvoiceLateMoneyCapture {
  captureInTransaction(input: {
    tx: Database;
    paymentId: string;
    stripePaymentIntentId: string | null;
    stripeChargeId: string | null;
    actorUserId: string;
  }): Promise<{ captured: boolean; afterCommit: () => Promise<void> }>;
}

/** Reads the state a Re-invoice screen shows, without locking anything. */
export interface IBidReinvoiceReader {
  read(
    creditedInvoiceId: string,
    booksMode: ReinvoiceBooksMode | null,
  ): Promise<ReinvoiceView | null>;
}

/**
 * Raises the one new invoice after a credit note, in one transaction under the lot's lock, then the
 * credited invoice's: the buyer's win is taken up again, the credited invoice's lines are copied
 * to a new invoice that follows it, its payment is made, and the audit event is written. The
 * credited invoice and its credit note are never changed.
 */
export interface IBidReinvoiceRepository {
  reinvoice(input: ReinvoiceInput): Promise<ReinvoiceOutcome>;
}
