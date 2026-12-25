import { laxReference } from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import {
  accountingDocument,
  bidInvoice,
  directBankRefund,
  directBankRefundAudit,
  lot,
  payment,
  paymentBankSource,
} from "@auction/db/schema";
import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type {
  BankSourceRow,
  BankSourceSealed,
  CreditNoteFacts,
  DirectBankRefundAuditEntry,
  DirectBankRefundAuditRow,
  DirectBankRefundRow,
  DirectBankRefundStatus,
  IDirectBankRefundRepository,
  NewBankSource,
  NewDirectBankRefund,
  PaymentCreditNotes,
  PaymentRefundFacts,
} from "../interfaces/direct-bank-refund.js";
import { DrizzlePaymentRefundRepository } from "./drizzle-payment-refund.repository.js";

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
    withdrawnBy: row.withdrawnBy,
    withdrawnAt: row.withdrawnAt,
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
  supersedesId: s.supersedesId,
};

/** A source row with its sealed number: the only read that returns it, and still not the digits. */
const SEALED_COLUMNS = { ...SOURCE_MASKED, accountNumberSealed: s.accountNumberSealed };

/** Direct bank refunds and the sending accounts they go back to (migration 0447). */
export class DrizzleDirectBankRefundRepository implements IDirectBankRefundRepository {
  constructor(private readonly db: Database) {}

  async lockPayment(paymentId: string, tx: Database): Promise<boolean> {
    const [located] = await tx
      .select({ lotId: payment.lotId, invoiceId: payment.invoiceId })
      .from(payment)
      .where(eq(payment.id, paymentId));
    if (!located) return false;
    // The repository-wide order (a re-invoice, a refund webhook and a payout take the same): the
    // lot, the invoice, then the invoice's payments sorted by id.
    await tx.select({ id: lot.id }).from(lot).where(eq(lot.id, located.lotId)).for("update");
    if (!located.invoiceId) {
      await tx
        .select({ id: payment.id })
        .from(payment)
        .where(eq(payment.id, paymentId))
        .for("update");
      await this.backfillRefunds(paymentId, tx);
      return true;
    }
    await tx
      .select({ id: bidInvoice.id })
      .from(bidInvoice)
      .where(eq(bidInvoice.id, located.invoiceId))
      .for("update");
    await tx
      .select({ id: payment.id })
      .from(payment)
      .where(eq(payment.invoiceId, located.invoiceId))
      .orderBy(asc(payment.id))
      .for("update");
    await this.backfillRefunds(paymentId, tx);
    return true;
  }

  /**
   * A refund the previous release handled has a payout line and no `payment_refund` row until it
   * is copied. Copied under the lock (idempotent, as the Stripe refund path does), it is part of
   * the sum the cap reads.
   */
  private async backfillRefunds(paymentId: string, tx: Database): Promise<void> {
    await tx.execute(sql`SELECT payment_refund_backfill_from_payout_lines(${paymentId}::uuid)`);
  }

  async findBankSource(paymentId: string, tx: Database = this.db): Promise<BankSourceRow | null> {
    const [row] = await tx
      .select(SOURCE_MASKED)
      .from(s)
      .where(and(eq(s.paymentId, paymentId), isNull(s.supersededAt)));
    return row ?? null;
  }

  async findBankSourceById(id: string, tx: Database = this.db): Promise<BankSourceRow | null> {
    const [row] = await tx.select(SOURCE_MASKED).from(s).where(eq(s.id, id));
    return row ?? null;
  }

  async findBankSourceSealed(
    paymentId: string,
    tx: Database = this.db,
  ): Promise<BankSourceSealed | null> {
    const [row] = await tx
      .select(SEALED_COLUMNS)
      .from(s)
      .where(and(eq(s.paymentId, paymentId), isNull(s.supersededAt)));
    return row ?? null;
  }

  async findBankSourceSealedById(
    id: string,
    tx: Database = this.db,
  ): Promise<BankSourceSealed | null> {
    const [row] = await tx.select(SEALED_COLUMNS).from(s).where(eq(s.id, id));
    return row ?? null;
  }

  async insertBankSource(input: NewBankSource, tx: Database): Promise<BankSourceRow | null> {
    if (input.supersedes) {
      // The old record is only ever marked; the database refuses any other change to it.
      await tx
        .update(s)
        .set({ supersededAt: input.at })
        .where(and(eq(s.id, input.supersedes), isNull(s.supersededAt)));
    }
    const [inserted] = await tx
      .insert(s)
      .values({
        paymentId: input.paymentId,
        sortCode: input.sortCode,
        accountNumberSealed: input.accountNumberSealed,
        accountLast4: input.accountLast4,
        recordedBy: input.recordedBy,
        recordedAt: input.at,
        supersedesId: input.supersedes ?? null,
      })
      .onConflictDoNothing()
      .returning(SOURCE_MASKED);
    return inserted ?? null;
  }

  async hasLiveRefundForPayment(paymentId: string, tx: Database = this.db): Promise<boolean> {
    const [row] = await tx
      .select({ id: r.id })
      .from(r)
      .where(and(eq(r.paymentId, paymentId), ne(r.status, "withdrawn")))
      .limit(1);
    return Boolean(row);
  }

  async otherRefundsOnPaymentPence(
    paymentId: string,
    excludingId: string,
    statuses: readonly DirectBankRefundStatus[],
    tx: Database = this.db,
  ): Promise<number> {
    const [row] = await tx
      .select({ total: sql<string>`coalesce(sum(${r.amountPence}), 0)::text` })
      .from(r)
      .where(
        and(eq(r.paymentId, paymentId), ne(r.id, excludingId), inArray(r.status, [...statuses])),
      );
    return Number(row?.total ?? 0);
  }

  async findCreditNotesForPayment(
    paymentId: string,
    tx: Database = this.db,
  ): Promise<PaymentCreditNotes> {
    const [paid] = await tx
      .select({
        invoiceId: payment.invoiceId,
        status: payment.status,
        amountPence: sql<string>`round(${payment.amount} * 100)::bigint::text`,
        transferReceivedPence: payment.transferReceivedPence,
        stripePaymentIntentId: payment.stripePaymentIntentId,
        stripeChargeId: payment.stripeChargeId,
        stripeRefundId: payment.stripeRefundId,
        paymentGroupId: payment.paymentGroupId,
      })
      .from(payment)
      .where(eq(payment.id, paymentId));
    if (!paid) return { paymentFound: false, payment: null, notes: [] };
    const facts = await this.paymentFacts(paymentId, paid, tx);
    if (!paid.invoiceId) return { paymentFound: true, payment: facts, notes: [] };
    const reference = laxReference("bid", "invoice", paid.invoiceId.toLowerCase());
    if (!reference.ok) return { paymentFound: true, payment: facts, notes: [] };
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
      payment: facts,
      notes: rows.map(({ hasRefund, ...note }) => ({ ...note, cancelsInvoice: !hasRefund })),
    };
  }

  /** How the payment was paid, what arrived on it, and what has left it already. */
  private async paymentFacts(
    paymentId: string,
    paid: {
      invoiceId: string | null;
      status: string;
      amountPence: string;
      transferReceivedPence: number;
      stripePaymentIntentId: string | null;
      stripeChargeId: string | null;
      stripeRefundId: string | null;
      paymentGroupId: string | null;
    },
    tx: Database,
  ): Promise<PaymentRefundFacts> {
    // The rail the way the books read it (`paidWith`): the group's rail, else the one rail every
    // checkout session used. A payment with no Stripe id and no session is one finance recorded.
    const rails = await tx.execute<{ rail: string | null }>(sql`
      select case
               when p.payment_group_id is not null then (
                 select g.checkout_rail from payment_group g where g.id = p.payment_group_id)
               when (select count(distinct s.rail) from payment_checkout_session s
                      where s.payment_id = p.id and s.rail is not null) = 1 then (
                 select max(s.rail) from payment_checkout_session s
                  where s.payment_id = p.id and s.rail is not null)
             end as rail
        from payment p
       where p.id = ${paymentId}`);
    const rail = rails.rows[0]?.rail ?? null;
    const recordedByFinance =
      rail === null && paid.stripePaymentIntentId === null && paid.stripeChargeId === null;
    const bankTransfer = rail === "gb_bank_transfer" || rail === "bank" || recordedByFinance;
    const captured = paid.status === "captured";
    const partReceived =
      ["pending", "requires_manual_review", "cancelled"].includes(paid.status) &&
      paid.transferReceivedPence > 0;
    const receivedPence = captured
      ? Number(paid.amountPence)
      : partReceived
        ? paid.transferReceivedPence
        : 0;
    // What Stripe already gave back, counted as the staff refund counts it: the buyer's refund
    // record (net of reversals), and refunds asked of Stripe that are pending or not recorded yet.
    const ledger = new DrizzlePaymentRefundRepository(this.db);
    const recorded = await ledger.sumRefundedPenceInTransaction(tx, paymentId);
    const pending = await ledger.sumUnrecordedRefundPenceInTransaction(tx, {
      id: paymentId,
      stripeChargeId: paid.stripeChargeId,
      paymentGroupId: paid.paymentGroupId,
    });
    return {
      paymentId,
      status: paid.status,
      bankTransfer,
      stripeRefunded: paid.stripeRefundId !== null,
      receivedPence,
      stripeRefundedPence: Math.max(0, recorded.pence) + pending,
      refundedInOtherCurrency: recorded.otherCurrencies.length > 0,
      movedToReinvoicePence: captured
        ? await this.movedToReinvoicePence(paymentId, paid, receivedPence, tx)
        : 0,
    };
  }

  /**
   * Money a re-invoice moved off this payment: the captured payments of the invoices that follow
   * this one and were paid from the same Stripe intent or charge, but only the part that this
   * payment's `receivedPence` included, so it is never more than what it received. Late money
   * that arrived after a part-payment was cancelled was never in `receivedPence`, so the caller
   * asks only for a captured payment (the part-payment's own money stays refundable), and a
   * follow-up paid with fresh money shares neither id and takes nothing.
   */
  private async movedToReinvoicePence(
    paymentId: string,
    paid: {
      invoiceId: string | null;
      stripePaymentIntentId: string | null;
      stripeChargeId: string | null;
    },
    receivedPence: number,
    tx: Database,
  ): Promise<number> {
    if (!paid.invoiceId || (!paid.stripePaymentIntentId && !paid.stripeChargeId)) return 0;
    const follower = bidInvoice;
    const [row] = await tx
      .select({
        total: sql<string>`coalesce(sum(round(${payment.amount} * 100)), 0)::bigint::text`,
      })
      .from(payment)
      .innerJoin(follower, eq(follower.id, payment.invoiceId))
      .where(
        and(
          eq(follower.followsInvoiceId, paid.invoiceId),
          ne(payment.id, paymentId),
          eq(payment.status, "captured"),
          sql`(${payment.stripePaymentIntentId} = ${paid.stripePaymentIntentId ?? null}
            or ${payment.stripeChargeId} = ${paid.stripeChargeId ?? null})`,
        ),
      );
    return Math.min(Number(row?.total ?? 0), Math.max(0, receivedPence));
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
    const [row] = await tx
      .select()
      .from(r)
      .where(and(eq(r.creditNoteDocumentId, documentId), ne(r.status, "withdrawn")));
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

  async markWithdrawn(
    id: string,
    input: { readonly actorId: string; readonly at: Date },
    tx: Database,
  ): Promise<DirectBankRefundRow> {
    const [row] = await tx
      .update(r)
      .set({
        status: "withdrawn",
        withdrawnBy: input.actorId,
        withdrawnAt: input.at,
        updatedAt: input.at,
      })
      .where(and(eq(r.id, id), eq(r.status, "requested")))
      .returning();
    if (!row) throw new Error(`direct_bank_refund ${id} cannot be withdrawn`);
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
      paymentId: entry.paymentId ?? null,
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
      paymentId: row.paymentId,
      idempotencyKey: row.idempotencyKey,
      action: row.action,
      actorId: row.actorId,
      detail: row.detail,
      occurredAt: row.occurredAt,
    }));
  }
}
