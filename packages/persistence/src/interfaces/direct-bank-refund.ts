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
export type DirectBankRefundStatus = "requested" | "approved" | "recorded";

export type DirectBankRefundBooksOutcome = "refunded" | "already_refunded" | "rejected";

export type DirectBankRefundAuditAction =
  | "requested"
  | "approved"
  | "refused"
  | "recorded_in_books"
  | "books_refunded"
  | "books_rejected";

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
  readonly recordedBy: string;
  readonly recordedAt: Date;
}

/** The only shape that carries a full account number; for the destination lock, never logged. */
export interface BankSourceWithNumber extends BankSourceRow {
  readonly accountNumber: string;
}

export interface RecordBankSourceInput {
  readonly paymentId: string;
  readonly sortCode: string;
  readonly accountNumber: string;
  readonly recordedBy: string;
}

export type RecordBankSourceResult =
  | { readonly kind: "recorded" | "unchanged"; readonly source: BankSourceRow }
  /** The payment already has a different sending account; it is never replaced. */
  | { readonly kind: "different_account_on_record"; readonly source: BankSourceRow };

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
  readonly notes: readonly (CreditNoteFacts & { readonly cancelsInvoice: boolean })[];
}

/** The Bid API's side: request, approve, record, and the audit trail. */
export interface IDirectBankRefundRepository {
  /** Idempotent per payment. A different account for a payment that has one is refused, not replaced. */
  recordBankSource(input: RecordBankSourceInput, tx?: Database): Promise<RecordBankSourceResult>;
  findBankSource(paymentId: string, tx?: Database): Promise<BankSourceRow | null>;
  /** The ONE read that returns the full number. Used only to run the domain's destination lock. */
  findBankSourceWithNumber(paymentId: string, tx?: Database): Promise<BankSourceWithNumber | null>;
  /** The credit notes issued against the invoice the payment was for (Bid only). */
  findCreditNotesForPayment(paymentId: string, tx?: Database): Promise<PaymentCreditNotes>;
  /** A credit note's facts; null when the document is not a credit note. */
  findCreditNote(documentId: string, tx?: Database): Promise<CreditNoteFacts | null>;
  /**
   * Locks the credit note's document row (`SELECT … FOR UPDATE`) so two requests or approvals on
   * it run one after the other. Lock order: this feature locks the credit-note document row and
   * then the refund row, and never a lot, invoice or payment row, so it cannot cross the global
   * order (lot, invoice, payments sorted, task keys sorted).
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
