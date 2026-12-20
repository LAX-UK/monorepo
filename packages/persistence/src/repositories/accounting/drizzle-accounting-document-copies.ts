import {
  type CopyRetrySchedule,
  DEFAULT_COPY_RETRY_SCHEDULE,
  type TargetMode,
  copyRetryDelayMs,
  copyRetryExhausted,
  parseLaxReference,
} from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import {
  accountingDocument,
  accountingDocumentCopy,
  accountingDocumentCopyAttempt,
} from "@auction/db/schema";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import type {
  AccountingClock,
  AccountingDocumentCopy,
  CopyFailure,
  GivenUpCopy,
  IAccountingDocumentCopies,
  InvoiceEmailDue,
  InvoiceEmailDueList,
  InvoiceEmailProduct,
  InvoiceEmailSkipReason,
  StoredAccountingDocument,
  UncopiedDocuments,
} from "../../interfaces/accounting.js";
import { rowToStored } from "../../lib/accounting-document-row.js";

const d = accountingDocument;
const c = accountingDocumentCopy;
const a = accountingDocumentCopyAttempt;

/** Bid and Shop invoices get a stored copy and an email; lax.art's and other kinds do not yet. */
const COPIED_PRODUCTS = ["bid", "shop"] as const;
const INVOICE_EMAIL_PRODUCTS: readonly InvoiceEmailProduct[] = COPIED_PRODUCTS;
const INVOICE = and(
  inArray(d.product, [...COPIED_PRODUCTS]),
  eq(d.kind, "invoice"),
  eq(d.targetProvider, "books"),
);
/**
 * Bid credit notes get a stored copy too (the buyer downloads it from the invoice card), but no
 * email: `listEmailDue` lists invoices only.
 */
const BID_CREDIT_NOTE = and(
  eq(d.product, "bid"),
  eq(d.kind, "credit_note"),
  eq(d.targetProvider, "books"),
);

export class DrizzleAccountingDocumentCopies implements IAccountingDocumentCopies {
  constructor(
    private readonly db: Database,
    private readonly clock: AccountingClock,
    private readonly retry: CopyRetrySchedule = DEFAULT_COPY_RETRY_SCHEDULE,
  ) {}

  async listUncopied(modes: readonly TargetMode[], limit: number): Promise<UncopiedDocuments> {
    if (modes.length === 0) return { documents: [], unreadable: [] };
    const nowMs = this.clock.now().getTime();
    const rows = await this.db
      .select()
      .from(d)
      .where(
        and(
          or(INVOICE, BID_CREDIT_NOTE),
          eq(d.state, "issued"),
          inArray(d.targetMode, [...modes]),
          notExists(this.db.select({ one: sql`1` }).from(c).where(eq(c.documentId, d.id))),
          // A document whose PDF could not be fetched waits out its back-off, and is left alone
          // for good once the cap is reached (it is listed by `listGivenUp`).
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(a)
              .where(
                and(
                  eq(a.documentId, d.id),
                  or(isNotNull(a.gaveUpAt), gt(a.nextAttemptAt, new Date(nowMs))),
                ),
              ),
          ),
        ),
      )
      // Newest first: a copy that cannot be fetched (it waits out a back-off, and the delayed
      // alert names it) never holds up the invoices issued after it.
      .orderBy(desc(d.updatedAt), desc(d.id))
      .limit(limit);
    const documents: StoredAccountingDocument[] = [];
    const unreadable: string[] = [];
    for (const row of rows) {
      const stored = rowToStored(row, nowMs);
      if (stored.ok) documents.push(stored.value);
      else unreadable.push(row.id);
    }
    return { documents, unreadable };
  }

  async record(copy: AccountingDocumentCopy): Promise<boolean> {
    const inserted = await this.db
      .insert(c)
      .values({
        documentId: copy.documentId,
        storageKey: copy.storageKey,
        byteSize: copy.byteSize,
        sha256: copy.sha256,
        rehearsal: copy.rehearsal,
        storedAt: copy.storedAt,
      })
      .onConflictDoNothing({ target: c.documentId })
      .returning({ documentId: c.documentId });
    return inserted.length > 0;
  }

  async recordFailure(documentId: string, reason: string, at: Date): Promise<CopyFailure> {
    const code = /^[a-z0-9_]{1,100}$/.test(reason) ? reason : "unknown";
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(a)
        .values({
          documentId,
          attempts: 1,
          lastAttemptAt: at,
          nextAttemptAt: new Date(at.getTime() + copyRetryDelayMs(1, this.retry)),
          lastReason: code,
          gaveUpAt: copyRetryExhausted(1, this.retry) ? at : null,
        })
        .onConflictDoUpdate({
          target: a.documentId,
          set: { attempts: sql`${a.attempts} + 1`, lastAttemptAt: at, lastReason: code },
        })
        .returning({ attempts: a.attempts, gaveUpAt: a.gaveUpAt });
      if (!row) throw new Error("accounting_copy_attempt_not_recorded");
      const gaveUp = row.gaveUpAt !== null || copyRetryExhausted(row.attempts, this.retry);
      const nextAttemptAt = new Date(at.getTime() + copyRetryDelayMs(row.attempts, this.retry));
      await tx
        .update(a)
        .set({ nextAttemptAt, gaveUpAt: gaveUp ? (row.gaveUpAt ?? at) : null })
        .where(eq(a.documentId, documentId));
      return { attempts: row.attempts, nextAttemptAt, gaveUp };
    });
  }

  async listGivenUp(modes: readonly TargetMode[], limit: number): Promise<readonly GivenUpCopy[]> {
    if (modes.length === 0) return [];
    const rows = await this.db
      .select({
        documentId: a.documentId,
        attempts: a.attempts,
        gaveUpAt: a.gaveUpAt,
        lastReason: a.lastReason,
      })
      .from(a)
      .innerJoin(d, eq(d.id, a.documentId))
      .where(
        and(
          isNotNull(a.gaveUpAt),
          or(INVOICE, BID_CREDIT_NOTE),
          eq(d.state, "issued"),
          inArray(d.targetMode, [...modes]),
          notExists(this.db.select({ one: sql`1` }).from(c).where(eq(c.documentId, d.id))),
        ),
      )
      .orderBy(asc(a.gaveUpAt), asc(a.documentId))
      .limit(limit);
    return rows.flatMap((row) =>
      row.gaveUpAt
        ? [
            {
              documentId: row.documentId,
              attempts: row.attempts,
              gaveUpAt: row.gaveUpAt,
              lastReason: row.lastReason,
            },
          ]
        : [],
    );
  }

  async listEmailDue(
    limit: number,
    products: readonly InvoiceEmailProduct[] = INVOICE_EMAIL_PRODUCTS,
  ): Promise<InvoiceEmailDueList> {
    if (products.length === 0) return { due: [], unreadable: [] };
    const rows = await this.db
      .select({
        documentId: c.documentId,
        storageKey: c.storageKey,
        reference: d.laxReference,
        product: d.product,
        number: d.providerNumber,
        grossPence: d.grossPence,
      })
      .from(c)
      .innerJoin(d, eq(d.id, c.documentId))
      .where(
        and(
          INVOICE,
          // Only the products the caller can email now: a product it cannot (the Shop with no
          // storefront address) never holds a place at the head of another product's list.
          inArray(d.product, [...products]),
          eq(d.state, "issued"),
          // A rehearsal is never emailed, and neither is a test organisation's invoice: only an
          // invoice Books issued live reaches a buyer.
          eq(c.rehearsal, false),
          eq(d.targetMode, "live"),
          isNull(c.emailQueuedAt),
          isNull(c.emailSkippedAt),
        ),
      )
      .orderBy(asc(c.storedAt), asc(c.documentId))
      .limit(limit);
    const due: InvoiceEmailDue[] = [];
    const unreadable: string[] = [];
    for (const row of rows) {
      const parsed = parseLaxReference(row.reference);
      const product = parsed.ok ? parsed.value.product : null;
      if (
        !parsed.ok ||
        row.number === null ||
        (product !== "bid" && product !== "shop") ||
        product !== row.product ||
        parsed.value.kind !== "invoice"
      ) {
        // Named, so the caller settles it and it never holds a place at the head of the list.
        unreadable.push(row.documentId);
        continue;
      }
      due.push({
        documentId: row.documentId,
        product,
        invoiceId: parsed.value.sourceId,
        number: row.number,
        grossPence: row.grossPence,
        storageKey: row.storageKey,
      });
    }
    return { due, unreadable };
  }

  async markEmailQueued(documentId: string, outboxId: string, at: Date): Promise<boolean> {
    const updated = await this.db
      .update(c)
      .set({ emailQueuedAt: at, emailOutboxId: outboxId })
      .where(
        and(
          eq(c.documentId, documentId),
          isNull(c.emailQueuedAt),
          isNull(c.emailSkippedAt),
          eq(c.rehearsal, false),
        ),
      )
      .returning({ documentId: c.documentId });
    return updated.length > 0;
  }

  async markEmailSkipped(
    documentId: string,
    reason: InvoiceEmailSkipReason,
    at: Date,
  ): Promise<boolean> {
    const updated = await this.db
      .update(c)
      .set({ emailSkippedAt: at, emailSkipReason: reason })
      .where(and(eq(c.documentId, documentId), isNull(c.emailQueuedAt), isNull(c.emailSkippedAt)))
      .returning({ documentId: c.documentId });
    return updated.length > 0;
  }
}
