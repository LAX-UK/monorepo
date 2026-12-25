import type { TargetMode } from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import type { StoredAccountingDocument } from "./accounting.js";

/**
 * Refunds paid outside Stripe, straight back to the account the money came from (migration 0447):
 * requested by one staff member, approved by a different one, then recorded against the credit
 * note that cancelled the invoice. Rows carry the sort code and the last four digits only; the
 * full account number is read through one method, `findBankSourceWithNumber`, for the service that
 * runs the domain's destination lock, and never leaves it.
 */
export type DirectBankRefundStatus = "requested" | "approved" | "recorded" | "withdrawn";

export type DirectBankRefundBooksOutcome = "refunded" | "already_refunded" | "rejected";

export type DirectBankRefundAuditAction =
  | "requested"
  | "approved"
  | "withdrawn"
  | "refused"
  | "recorded_in_books"
  | "books_refunded"
  | "books_rejected"
  | "source_recorded"
  | "source_superseded";

/** One direct bank refund as stored. The account is masked: sort code and last four only. */
export interface DirectBankRefundRow {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly paymentId: string;
  readonly bankSourceId: string;
  readonly sortCode: string;
  readonly accountLast4: string;
  readonly creditNoteDocumentId: string;
  readonly creditNoteReference: string;
  readonly amountPence: number;
  readonly reason: string;
  readonly status: DirectBankRefundStatus;
  readonly requestedBy: string;
  readonly requestedAt: Date;
  readonly approvedBy: string | null;
  readonly approvedAt: Date | null;
  /** The day the money left the bank, `YYYY-MM-DD`; set when recorded. */
  readonly paidOn: string | null;
  readonly recordedBy: string | null;
  readonly recordedAt: Date | null;
  readonly withdrawnBy: string | null;
  readonly withdrawnAt: Date | null;
  /** What the books answered; null until the worker has settled it. */
  readonly books: {
    readonly outcome: DirectBankRefundBooksOutcome;
    readonly settledAt: Date;
    readonly rehearsal: boolean;
    readonly reason: string | null;
  } | null;
  readonly updatedAt: Date;
}

export interface NewDirectBankRefund {
  readonly idempotencyKey: string;
  readonly paymentId: string;
  readonly bankSourceId: string;
  readonly sortCode: string;
  readonly accountLast4: string;
  readonly creditNoteDocumentId: string;
  readonly creditNoteReference: string;
  readonly amountPence: number;
  readonly reason: string;
  readonly requestedBy: string;
  readonly requestedAt: Date;
}

export interface DirectBankRefundAuditEntry {
  readonly refundId: string | null;
  /** Set on the history of a payment's sending account. */
  readonly paymentId?: string | null;
  readonly idempotencyKey: string | null;
  readonly action: DirectBankRefundAuditAction;
  readonly actorId: string | null;
  /** Masked facts only: never an account number. */
  readonly detail: Readonly<Record<string, unknown>>;
  readonly occurredAt: Date;
}

export interface DirectBankRefundAuditRow extends DirectBankRefundAuditEntry {
  readonly id: number;
}

/** The known sending account of a bank payment, without its number. */
export interface BankSourceRow {
  readonly id: string;
  readonly paymentId: string;
  readonly sortCode: string;
  readonly accountLast4: string;
  /** The staff member who named the account; never the one who approves a refund to it. */
  readonly recordedBy: string;
  readonly recordedAt: Date;
  /** The earlier record this one corrects, if any. */
  readonly supersedesId: string | null;
}

/**
 * The only shape that carries the account number, and only sealed (`v1:` envelope): the service
 * opens it to run the domain's destination lock and the "same account" comparison, and nothing
 * here, in a log or in a response ever holds the digits.
 */
export interface BankSourceSealed extends BankSourceRow {
  readonly accountNumberSealed: string;
}

export interface NewBankSource {
  readonly paymentId: string;
  readonly sortCode: string;
  /** Already sealed by the service; the digits were validated by the domain first. */
  readonly accountNumberSealed: string;
  readonly accountLast4: string;
  readonly recordedBy: string;
  /** The current record this one replaces (it is marked superseded in the same transaction). */
  readonly supersedes?: string;
  readonly at: Date;
}

/**
 * What a bank refund needs to know of the payment it goes back against (read under the payment's
 * lock). Only a bank-transfer payment with money received and no Stripe refund can be refunded by
 * bank, and never for more than `receivedPence` less the other refunds and what a re-invoice took.
 */
export interface PaymentRefundFacts {
  readonly paymentId: string;
  readonly status: string;
  /** Paid by bank transfer (a Stripe bank transfer or one finance recorded), not by card. */
  readonly bankTransfer: boolean;
  /** Stripe has refunded this payment already (`stripe_refund_id` is set). */
  readonly stripeRefunded: boolean;
  /** Captured (the full amount), or a part-payment's `transfer_received_pence`; 0 when none arrived. */
  readonly receivedPence: number;
  /**
   * Pence Stripe has given back on this payment, counted as a staff refund counts them: the
   * buyer's refund record (net of reversals) plus refunds asked of Stripe that are pending or not
   * recorded yet. A part refund leaves the payment captured with no `stripe_refund_id`, so this
   * is what keeps it from being refunded again by bank.
   */
  readonly stripeRefundedPence: number;
  /** A refund in another currency is on the record, so what is left cannot be measured. */
  readonly refundedInOtherCurrency: boolean;
  /**
   * Pence a re-invoice moved from this payment to the following invoice's payment: only money
   * that `receivedPence` included (never the late money of a cancelled part-payment).
   */
  readonly movedToReinvoicePence: number;
}

/** The credit note a refund goes back against, as the service needs it. */
export interface CreditNoteFacts {
  readonly documentId: string;
  readonly reference: string;
  readonly grossPence: number;
  readonly state: string;
  readonly product: string;
}

/**
 * What the books hold for the invoice a payment was for: its credit notes, each with whether it
 * only cancelled the invoice (no money given back through it). Added by the API's change.
 */
export interface PaymentCreditNotes {
  readonly paymentFound: boolean;
  /** What the payment itself shows; null when the payment does not exist. */
  readonly payment: PaymentRefundFacts | null;
  readonly notes: readonly (CreditNoteFacts & { readonly cancelsInvoice: boolean })[];
}

/** The Bid API's side: request, approve, withdraw, record, and the audit trail. */
export interface IDirectBankRefundRepository {
  /**
   * Locks what a refund of this payment depends on, in the repository-wide order: the lot, the
   * invoice, then the invoice's payments sorted by id (the order a re-invoice, a refund webhook and
   * a payout take). False when the payment does not exist. Call it before any other lock of this
   * feature, so a request, an approval and a re-invoice that race one payment run one after another.
   */
  lockPayment(paymentId: string, tx: Database): Promise<boolean>;
  /** The payment's current sending account (the one no later record has corrected), masked. */
  findBankSource(paymentId: string, tx?: Database): Promise<BankSourceRow | null>;
  /** One sending account record by id (the one a refund is locked to), masked. */
  findBankSourceById(id: string, tx?: Database): Promise<BankSourceRow | null>;
  /** The payment's current sending account with its sealed number, to be opened by the service. */
  findBankSourceSealed(paymentId: string, tx?: Database): Promise<BankSourceSealed | null>;
  /** The sealed number of one record, by id. */
  findBankSourceSealedById(id: string, tx?: Database): Promise<BankSourceSealed | null>;
  /**
   * Adds a sending account. With `supersedes` it first marks that record superseded (never edits
   * it otherwise). Null when the payment already has a current account (a race the caller reads again).
   */
  insertBankSource(input: NewBankSource, tx: Database): Promise<BankSourceRow | null>;
  /** True when a refund for the payment is requested, approved or recorded (not withdrawn). */
  hasLiveRefundForPayment(paymentId: string, tx?: Database): Promise<boolean>;
  /** Pence of the payment's other live refunds, by the statuses that count (cap input). */
  otherRefundsOnPaymentPence(
    paymentId: string,
    excludingId: string,
    statuses: readonly DirectBankRefundStatus[],
    tx?: Database,
  ): Promise<number>;
  /**
   * The credit notes issued against the invoice the payment was for (Bid only), and the payment's
   * own facts: how it was paid, what was received, whether Stripe refunded it, what a re-invoice took.
   */
  findCreditNotesForPayment(paymentId: string, tx?: Database): Promise<PaymentCreditNotes>;
  /** A credit note's facts; null when the document is not a credit note. */
  findCreditNote(documentId: string, tx?: Database): Promise<CreditNoteFacts | null>;
  /**
   * Locks the credit note's document row (`SELECT … FOR UPDATE`) so two requests or approvals on
   * it run one after the other. Lock order of this feature: the payment (`lockPayment`: lot,
   * invoice, payments sorted), then the credit-note document row, then the refund row.
   */
  lockCreditNote(documentId: string, tx: Database): Promise<void>;
  /** The refund with this key when one exists (a repeat), else the new row. */
  insertRequested(
    input: NewDirectBankRefund,
    tx?: Database,
  ): Promise<{ readonly refund: DirectBankRefundRow; readonly created: boolean }>;
  findById(id: string, tx?: Database): Promise<DirectBankRefundRow | null>;
  /** The refund's row locked (`FOR UPDATE`), after the credit note's. */
  findByIdForUpdate(id: string, tx: Database): Promise<DirectBankRefundRow | null>;
  /** The live (not withdrawn) refund for a credit note. */
  findByCreditNote(documentId: string, tx?: Database): Promise<DirectBankRefundRow | null>;
  /** Pence of other refunds against the credit note that are approved or recorded (cap input). */
  othersApprovedOrRecordedPence(
    creditNoteDocumentId: string,
    excludingId: string,
    tx: Database,
  ): Promise<number>;
  markApproved(
    id: string,
    input: { readonly approverId: string; readonly at: Date },
    tx: Database,
  ): Promise<DirectBankRefundRow>;
  /** Frees the credit note: only a refund that is still requested can be withdrawn (an approved one may already be paid). */
  markWithdrawn(
    id: string,
    input: { readonly actorId: string; readonly at: Date },
    tx: Database,
  ): Promise<DirectBankRefundRow>;
  markRecorded(
    id: string,
    input: { readonly actorId: string; readonly paidOn: string; readonly at: Date },
    tx: Database,
  ): Promise<DirectBankRefundRow>;
  /** Newest first. */
  list(filter?: {
    readonly status?: DirectBankRefundStatus;
    readonly limit?: number;
  }): Promise<readonly DirectBankRefundRow[]>;
  appendAudit(entry: DirectBankRefundAuditEntry, tx?: Database): Promise<void>;
  /** Oldest first. */
  listAudit(refundId: string): Promise<readonly DirectBankRefundAuditRow[]>;
}

/** What the worker records after asking the books to refund the credit note from the bank. */
export interface DirectBankRefundBooksRecord {
  readonly outcome: DirectBankRefundBooksOutcome;
  /** A dry run's rehearsal: nothing was refunded in any books. */
  readonly rehearsal: boolean;
  /** Why it was refused; only for `rejected`. */
  readonly reason?: string;
}

export interface DirectBankRefundDue {
  readonly refund: DirectBankRefundRow;
  readonly creditNote: StoredAccountingDocument;
}

export interface DirectBankRefundDueList {
  readonly due: readonly DirectBankRefundDue[];
  /** Ids of credit notes that could not be read; the others are still listed. */
  readonly unreadable: readonly string[];
}

/** `settled`: outcome recorded. `skipped`: another worker holds it, it is settled, or no answer to record. */
export type DirectBankRefundSettle = "settled" | "skipped";

/** The worker's side: record a recorded refund in the books, once. */
export interface IDirectBankRefundBooks {
  /**
   * Recorded refunds with no books answer yet, whose credit note is issued and aimed at one of
   * `modes`, least recently touched first.
   */
  listDue(modes: readonly TargetMode[], limit: number): Promise<DirectBankRefundDueList>;
  /**
   * Runs `step` while holding the refund row (`FOR UPDATE SKIP LOCKED`, books answer re-checked
   * under the lock) and writes what it returns, with an audit row, in the same transaction. A
   * `rejected` answer also holds the credit note for a person (`DIRECT_BANK_REFUND_REFUSED`).
   * Nothing is written when `step` returns null (try again next run).
   */
  settleExclusively(
    refundId: string,
    step: () => Promise<DirectBankRefundBooksRecord | null>,
  ): Promise<DirectBankRefundSettle>;
}
