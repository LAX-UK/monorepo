import type { TargetMode } from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import { accountingDocument, directBankRefund, directBankRefundAudit } from "@auction/db/schema";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { AccountingClock } from "../../interfaces/accounting.js";
import type {
  DirectBankRefundBooksRecord,
  DirectBankRefundDue,
  DirectBankRefundDueList,
  DirectBankRefundSettle,
  IDirectBankRefundBooks,
} from "../../interfaces/direct-bank-refund.js";
import { DIRECT_BANK_REFUND_REFUSED } from "../../lib/accounting-credit-note-refund-due.js";
import { applyLockedTransition } from "../../lib/accounting-document-move.js";
import { rowToStored } from "../../lib/accounting-document-row.js";
import { toDirectBankRefundRow } from "../drizzle-direct-bank-refund.repository.js";

const r = directBankRefund;
const d = accountingDocument;

/**
 * Direct bank refunds that are recorded and waiting for the books. The step runs while this worker
 * holds the refund row, and its answer is written in the same transaction, so a refund is recorded
 * in the books once, whichever worker runs it.
 */
export class DrizzleDirectBankRefundBooks implements IDirectBankRefundBooks {
  constructor(
    private readonly db: Database,
    private readonly clock: AccountingClock,
  ) {}

  async listDue(modes: readonly TargetMode[], limit: number): Promise<DirectBankRefundDueList> {
    if (modes.length === 0 || limit <= 0) return { due: [], unreadable: [] };
    const rows = await this.db
      .select({ refund: r, document: d })
      .from(r)
      .innerJoin(d, eq(d.id, r.creditNoteDocumentId))
      .where(
        and(
          eq(r.status, "recorded"),
          isNull(r.booksOutcome),
          eq(d.kind, "credit_note"),
          eq(d.state, "issued"),
          eq(d.targetProvider, "books"),
          inArray(d.targetMode, [...modes]),
        ),
      )
      // Least recently touched first: one whose last answer was unknown goes behind the others.
      .orderBy(asc(r.updatedAt), asc(r.id))
      .limit(limit);
    const nowMs = this.clock.now().getTime();
    const due: DirectBankRefundDue[] = [];
    const unreadable: string[] = [];
    for (const row of rows) {
      const stored = rowToStored(row.document, nowMs);
      if (!stored.ok) {
        unreadable.push(row.document.id);
        continue;
      }
      due.push({ refund: toDirectBankRefundRow(row.refund), creditNote: stored.value });
    }
    return { due, unreadable };
  }

  async settleExclusively(
    refundId: string,
    step: () => Promise<DirectBankRefundBooksRecord | null>,
  ): Promise<DirectBankRefundSettle> {
    return this.db.transaction(async (tx) => {
      // Held for the step only; a worker that finds it held leaves it to the holder. The answer
      // is checked again under the lock, so a refund settled meanwhile is not recorded twice.
      const [held] = await tx
        .select()
        .from(r)
        .where(and(eq(r.id, refundId), eq(r.status, "recorded"), isNull(r.booksOutcome)))
        .for("update", { skipLocked: true });
      if (!held) return "skipped";
      const record = await step();
      const now = this.clock.now();
      if (record === null) {
        // No answer to record: note the attempt, so the next run tries the others first.
        await tx.update(r).set({ updatedAt: now }).where(eq(r.id, held.id));
        return "skipped";
      }
      await tx
        .update(r)
        .set({
          booksOutcome: record.outcome,
          booksSettledAt: now,
          booksRehearsal: record.rehearsal,
          booksReason: record.reason ?? null,
          updatedAt: now,
        })
        .where(eq(r.id, held.id));
      await tx.insert(directBankRefundAudit).values({
        refundId: held.id,
        idempotencyKey: held.idempotencyKey,
        action: record.outcome === "rejected" ? "books_rejected" : "books_refunded",
        actorId: null,
        detail: {
          outcome: record.outcome,
          rehearsal: record.rehearsal,
          creditNoteReference: held.creditNoteReference,
          amountPence: held.amountPence,
          ...(record.reason ? { reason: record.reason } : {}),
        },
        occurredAt: now,
      });
      if (record.outcome === "rejected") {
        // Not recorded for anyone: the credit note is held for a person ("Needs a person") in the
        // same transaction, and the refund is recorded in Books by hand.
        const [note] = await tx
          .select()
          .from(d)
          .where(eq(d.id, held.creditNoteDocumentId))
          .for("update");
        if (note) {
          const moved = await applyLockedTransition(
            tx,
            note,
            { action: "hold", reason: DIRECT_BANK_REFUND_REFUSED },
            now,
          );
          if (!moved.ok) {
            throw new Error(`credit note ${note.id} could not be held: ${moved.refusal.code}`);
          }
        }
      }
      return "settled";
    });
  }
}
