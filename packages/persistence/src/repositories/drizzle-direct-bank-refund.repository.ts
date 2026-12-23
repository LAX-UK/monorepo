import { laxReference } from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import {
  accountingDocument,
  directBankRefund,
  directBankRefundAudit,
  payment,
  paymentBankSource,
} from "@auction/db/schema";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type {
  BankSourceRow,
  BankSourceWithNumber,
  CreditNoteFacts,
  DirectBankRefundAuditEntry,
  DirectBankRefundAuditRow,
  DirectBankRefundRow,
  DirectBankRefundStatus,
  IDirectBankRefundRepository,
  NewDirectBankRefund,
  PaymentCreditNotes,
  RecordBankSourceInput,
  RecordBankSourceResult,
} from "../interfaces/direct-bank-refund.js";

const r = directBankRefund;
const s = paymentBankSource;

type RefundDbRow = typeof directBankRefund.$inferSelect;

export function toDirectBankRefundRow(row: RefundDbRow): DirectBankRefundRow {
  return {
    id: row.id,
    idempotencyKey: row.idempotencyKey,
    paymentId: row.paymentId,
    bankSourceId: row.bankSourceId,
    sortCode: row.sortCode,
    accountLast4: row.accountLast4,
    creditNoteDocumentId: row.creditNoteDocumentId,
    creditNoteReference: row.creditNoteReference,
    amountPence: row.amountPence,
    reason: row.reason,
    status: row.status,
    requestedBy: row.requestedBy,
    requestedAt: row.requestedAt,
    approvedBy: row.approvedBy,
    approvedAt: row.approvedAt,
    paidOn: row.paidOn,
    recordedBy: row.recordedBy,
    recordedAt: row.recordedAt,
    books:
      row.booksOutcome && row.booksSettledAt && row.booksRehearsal !== null
        ? {
            outcome: row.booksOutcome,
            settledAt: row.booksSettledAt,
            rehearsal: row.booksRehearsal,
            reason: row.booksReason,
          }
        : null,
    updatedAt: row.updatedAt,
  };
}

/** The columns of a source row that may be read without its number. */
const SOURCE_MASKED = {
  id: s.id,
  paymentId: s.paymentId,
  sortCode: s.sortCode,
  accountLast4: s.accountLast4,
  recordedBy: s.recordedBy,
  recordedAt: s.recordedAt,
};

/** Direct bank refunds and the sending accounts they go back to (migration 0447). */
export class DrizzleDirectBankRefundRepository implements IDirectBankRefundRepository {
  constructor(private readonly db: Database) {}

  async recordBankSource(
    input: RecordBankSourceInput,
    tx: Database = this.db,
  ): Promise<RecordBankSourceResult> {
    const inserted = await tx
      .insert(s)
      .values({
        paymentId: input.paymentId,
        sortCode: input.sortCode,
        accountNumber: input.accountNumber,
        recordedBy: input.recordedBy,
      })
      .onConflictDoNothing({ target: s.paymentId })
      .returning(SOURCE_MASKED);
    if (inserted[0]) return { kind: "recorded", source: inserted[0] };
    const [held] = await tx
      .select({ ...SOURCE_MASKED, same: sql<boolean>`${s.accountNumber} = ${input.accountNumber}` })
      .from(s)
      .where(eq(s.paymentId, input.paymentId));
    if (!held) throw new Error("payment_bank_source vanished after a conflict");
    const { same, ...source } = held;
    return same && source.sortCode === input.sortCode
      ? { kind: "unchanged", source }
      : { kind: "different_account_on_record", source };
  }

  async findBankSource(paymentId: string, tx: Database = this.db): Promise<BankSourceRow | null> {
    const [row] = await tx.select(SOURCE_MASKED).from(s).where(eq(s.paymentId, paymentId));
    return row ?? null;
  }

  async findBankSourceWithNumber(
    paymentId: string,
    tx: Database = this.db,
  ): Promise<BankSourceWithNumber | null> {
    const [row] = await tx
      .select({ ...SOURCE_MASKED, accountNumber: s.accountNumber })
      .from(s)
      .where(eq(s.paymentId, paymentId));
    return row ?? null;
  }

  async findCreditNotesForPayment(
    paymentId: string,
    tx: Database = this.db,
  ): Promise<PaymentCreditNotes> {
    const [paid] = await tx
      .select({ invoiceId: payment.invoiceId })
      .from(payment)
      .where(eq(payment.id, paymentId));
    if (!paid) return { paymentFound: false, notes: [] };
    if (!paid.invoiceId) return { paymentFound: true, notes: [] };
    const reference = laxReference("bid", "invoice", paid.invoiceId.toLowerCase());
    if (!reference.ok) return { paymentFound: true, notes: [] };
    const d = accountingDocument;
    const rows = await tx
      .select({
        documentId: d.id,
        reference: d.laxReference,
        grossPence: d.grossPence,
        state: d.state,
        product: d.product,
        // A credit note that gave money back carries `refund`; a cancellation does not.
        hasRefund: sql<boolean>`${d.payload} ? 'refund'`,
      })
      .from(d)
      .where(
        and(
          eq(d.product, "bid"),
          eq(d.kind, "credit_note"),
          sql`${d.payload} ->> 'invoiceReference' = ${reference.value}`,
          ne(d.state, "cancelled"),
        ),
      )
      .orderBy(asc(d.createdAt), asc(d.id));
    return {
      paymentFound: true,
      notes: rows.map(({ hasRefund, ...note }) => ({ ...note, cancelsInvoice: !hasRefund })),
    };
  }

  async findCreditNote(
    documentId: string,
    tx: Database = this.db,
  ): Promise<CreditNoteFacts | null> {
    const d = accountingDocument;
    const [row] = await tx
      .select({
        documentId: d.id,
        reference: d.laxReference,
        grossPence: d.grossPence,
        state: d.state,
        product: d.product,
      })
      .from(d)
      .where(and(eq(d.id, documentId), eq(d.kind, "credit_note")));
    return row ?? null;
  }

  async lockCreditNote(documentId: string, tx: Database): Promise<void> {
    await tx
      .select({ id: accountingDocument.id })
      .from(accountingDocument)
      .where(eq(accountingDocument.id, documentId))
      .for("update");
  }

  async insertRequested(input: NewDirectBankRefund, tx: Database = this.db) {
    const inserted = await tx
      .insert(r)
      .values({
        idempotencyKey: input.idempotencyKey,
        paymentId: input.paymentId,
        bankSourceId: input.bankSourceId,
        sortCode: input.sortCode,
        accountLast4: input.accountLast4,
        creditNoteDocumentId: input.creditNoteDocumentId,
        creditNoteReference: input.creditNoteReference,
        amountPence: input.amountPence,
        reason: input.reason,
        requestedBy: input.requestedBy,
        requestedAt: input.requestedAt,
      })
      .onConflictDoNothing({ target: r.idempotencyKey })
      .returning();
    if (inserted[0]) return { refund: toDirectBankRefundRow(inserted[0]), created: true };
    const [existing] = await tx.select().from(r).where(eq(r.idempotencyKey, input.idempotencyKey));
    if (!existing) throw new Error("direct_bank_refund vanished after a conflict");
    return { refund: toDirectBankRefundRow(existing), created: false };
  }

  async findById(id: string, tx: Database = this.db): Promise<DirectBankRefundRow | null> {
    const [row] = await tx.select().from(r).where(eq(r.id, id));
    return row ? toDirectBankRefundRow(row) : null;
  }

  async findByIdForUpdate(id: string, tx: Database): Promise<DirectBankRefundRow | null> {
    const [row] = await tx.select().from(r).where(eq(r.id, id)).for("update");
    return row ? toDirectBankRefundRow(row) : null;
  }

  async findByCreditNote(
    documentId: string,
    tx: Database = this.db,
  ): Promise<DirectBankRefundRow | null> {
    const [row] = await tx.select().from(r).where(eq(r.creditNoteDocumentId, documentId));
    return row ? toDirectBankRefundRow(row) : null;
  }

  async othersApprovedOrRecordedPence(
    creditNoteDocumentId: string,
    excludingId: string,
    tx: Database,
  ): Promise<number> {
    const [row] = await tx
      .select({ total: sql<string>`coalesce(sum(${r.amountPence}), 0)::text` })
      .from(r)
      .where(
        and(
          eq(r.creditNoteDocumentId, creditNoteDocumentId),
          ne(r.id, excludingId),
          inArray(r.status, ["approved", "recorded"]),
        ),
      );
    return Number(row?.total ?? 0);
  }

  async markApproved(
    id: string,
    input: { readonly approverId: string; readonly at: Date },
    tx: Database,
  ): Promise<DirectBankRefundRow> {
    const [row] = await tx
      .update(r)
      .set({
        status: "approved",
        approvedBy: input.approverId,
        approvedAt: input.at,
        updatedAt: input.at,
      })
      .where(and(eq(r.id, id), eq(r.status, "requested")))
      .returning();
    if (!row) throw new Error(`direct_bank_refund ${id} is not waiting for approval`);
    return toDirectBankRefundRow(row);
  }

  async markRecorded(
    id: string,
    input: { readonly actorId: string; readonly paidOn: string; readonly at: Date },
    tx: Database,
  ): Promise<DirectBankRefundRow> {
    const [row] = await tx
      .update(r)
      .set({
        status: "recorded",
        paidOn: input.paidOn,
        recordedBy: input.actorId,
        recordedAt: input.at,
        updatedAt: input.at,
      })
      .where(and(eq(r.id, id), eq(r.status, "approved")))
      .returning();
    if (!row) throw new Error(`direct_bank_refund ${id} is not approved`);
    return toDirectBankRefundRow(row);
  }

  async list(
    filter: { readonly status?: DirectBankRefundStatus; readonly limit?: number } = {},
  ): Promise<readonly DirectBankRefundRow[]> {
    const rows = await this.db
      .select()
      .from(r)
      .where(filter.status ? eq(r.status, filter.status) : undefined)
      .orderBy(desc(r.requestedAt), desc(r.id))
      .limit(filter.limit ?? 100);
    return rows.map(toDirectBankRefundRow);
  }

  async appendAudit(entry: DirectBankRefundAuditEntry, tx: Database = this.db): Promise<void> {
    await tx.insert(directBankRefundAudit).values({
      refundId: entry.refundId,
      idempotencyKey: entry.idempotencyKey,
      action: entry.action,
      actorId: entry.actorId,
      detail: { ...entry.detail },
      occurredAt: entry.occurredAt,
    });
  }

  async listAudit(refundId: string): Promise<readonly DirectBankRefundAuditRow[]> {
    const a = directBankRefundAudit;
    const rows = await this.db.select().from(a).where(eq(a.refundId, refundId)).orderBy(asc(a.id));
    return rows.map((row) => ({
      id: row.id,
      refundId: row.refundId,
      idempotencyKey: row.idempotencyKey,
      action: row.action,
      actorId: row.actorId,
      detail: row.detail,
      occurredAt: row.occurredAt,
    }));
  }
}
