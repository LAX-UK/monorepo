import type {
  LateMoneyBlock,
  ReinvoiceFacts,
  ReinvoiceRepositoryRefusalCode,
  ReinvoiceStoredRefusalCode,
} from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import type { IAccountingCreditNotes, IAccountingDocumentLookup } from "./accounting.js";
import type { IUnappliedMoneyReader } from "./unapplied-money.reader.js";

export type { LateMoneyBlock, ReinvoiceRepositoryRefusalCode, ReinvoiceStoredRefusalCode };

/** The Bid accounting mode credit notes are counted in: the one the switch aims Bid at now. */
export type ReinvoiceBooksMode = "dry_run" | "test_org" | "live";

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
   * Why the payment the invoice was paid with cannot be followed (it is not a cancelled payment,
   * nor a blocked capture's refund that still stands), or null. The card and the action both read
   * this, so what the card offers is what the action accepts.
   */
  readonly paymentRefusal: "payment_record_missing" | "payment_not_cancelled" | null;
  /**
   * Late money already received for the cancelled payment, when the design lets it be applied to
   * the new invoice; null when none has arrived (the buyer pays the new invoice themselves).
   */
  readonly lateMoney: ReinvoiceLateMoney | null;
  /**
   * Why received money cannot be applied to a new invoice, when it cannot: a code, never words
   * (`reinvoiceRefusalMessage` in the accounting domain says it). `detail` is what the domain's
   * rule found, for the one code that quotes it.
   */
  readonly lateMoneyRefusal: {
    readonly code: ReinvoiceStoredRefusalCode;
    readonly detail?: string;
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
   * Whether late money for this payer must not be captured: `hold` for an AML hold or sanctions
   * block, `account` for a closed, under-review or unverified account, null when it may be. Asked
   * after the locks are taken, only when late money is to be applied; it may throw, which refuses
   * nothing and rolls everything back.
   */
  readonly lateMoneyBlock: (payer: ReinvoiceLateMoney["payer"]) => Promise<LateMoneyBlock | null>;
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
      /** The code only; the sentence is `reinvoiceRefusalMessage(code, detail)`. */
      readonly code: ReinvoiceRepositoryRefusalCode;
      /** What the domain's rule said, when the refusal is the rule's. */
      readonly detail?: string;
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

/**
 * The readers the re-invoice builds from the connection it reads on: the plain one, and the
 * transaction's own while it holds its locks. Given to the reader and the repository, never made
 * inside them.
 */
export interface IReinvoiceReaders {
  unapplied(db: Database): IUnappliedMoneyReader;
  documents(db: Database): IAccountingDocumentLookup & IAccountingCreditNotes;
}
