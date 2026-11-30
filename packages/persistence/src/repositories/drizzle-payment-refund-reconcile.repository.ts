import type { Database } from "@auction/db";
import { payment, paymentExternalRef, paymentRefundReconcile } from "@auction/db/schema";
import { type SQL, and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import {
  type IPaymentRefundReconcileRepository,
  PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS,
  type PaymentRefundReconcileInput,
  type PaymentRefundReconcilePayload,
  type PaymentRefundReconcileRow,
  ReconcileQueueOccupied,
} from "../interfaces/payment-refund-reconcile.repository.js";

const OLD_KEY = "payment_refund_reconcile_payment_id_unique";

/** Whether the error is the old one-row-per-payment key refusing a second row (code 23505). */
function isOldKeyViolation(error: unknown): boolean {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const { code, constraint } = e as { code?: string; constraint?: string };
    if (code === "23505" && constraint === OLD_KEY) return true;
  }
  return false;
}

export class DrizzlePaymentRefundReconcileRepository implements IPaymentRefundReconcileRepository {
  constructor(private readonly db: Database) {}

  async enqueue(input: PaymentRefundReconcileInput): Promise<void> {
    await this.upsert(input, {
      onInsert: {},
      // A queued row is retried afresh and its last error cleared, but a row that has stopped
      // (out of attempts) keeps the reason finance reads.
      onUpdate: {
        lastError: sql`CASE WHEN ${paymentRefundReconcile.attempts} >= ${PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS} THEN ${paymentRefundReconcile.lastError} ELSE NULL END`,
      },
    });
  }

  async flagStopped(input: PaymentRefundReconcileInput & { error: string }): Promise<void> {
    const stopped = {
      reconciledAt: null,
      attempts: PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS,
      lastError: input.error,
    };
    await this.upsert(input, { onInsert: stopped, onUpdate: stopped });
  }

  /**
   * Writes the row of this payment and Stripe refund: updates the one already there, or inserts
   * it. A refund queued with no id and now named takes over that row, so it is one row and not
   * two. It is a lookup, then an update, then an insert, under a lock on the payment, so it does
   * not depend on which unique key the table has: the same code runs with the old
   * one-row-per-payment key present and after it is dropped. While the old key exists, a refund
   * that finds a different refund's row cannot have a row of its own; that is refused loudly
   * (`ReconcileQueueOccupied`) and never written over the other refund's row.
   * `onInsert` and `onUpdate` are what the row holds beyond the refund itself.
   */
  private async upsert(
    input: PaymentRefundReconcileInput,
    state: {
      onInsert: Partial<
        Pick<typeof paymentRefundReconcile.$inferInsert, "reconciledAt" | "attempts" | "lastError">
      >;
      onUpdate: Partial<
        Pick<typeof paymentRefundReconcile.$inferInsert, "reconciledAt" | "attempts"> & {
          lastError: SQL | string | null;
        }
      >;
    },
  ): Promise<void> {
    const now = new Date();
    const refund = { adminUserId: input.adminUserId, payload: input.payload, updatedAt: now };
    await this.db.transaction(async (tx) => {
      // One writer per payment at a time, so the lookup below cannot go stale before the insert.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${input.paymentId}))`);
      if (input.stripeRefundId !== null) await this.adoptRowWithoutRefundId(tx, input, now);
      const updated = await tx
        .update(paymentRefundReconcile)
        .set({ ...refund, ...state.onUpdate })
        .where(
          and(
            eq(paymentRefundReconcile.paymentId, input.paymentId),
            sql`${paymentRefundReconcile.stripeRefundId} IS NOT DISTINCT FROM ${input.stripeRefundId}`,
          ),
        )
        .returning({ id: paymentRefundReconcile.id });
      if (updated.length > 0) return;
      try {
        await tx.insert(paymentRefundReconcile).values({
          paymentId: input.paymentId,
          stripeRefundId: input.stripeRefundId,
          createdAt: now,
          ...refund,
          ...state.onInsert,
        });
      } catch (e) {
        if (isOldKeyViolation(e)) {
          throw new ReconcileQueueOccupied(input.paymentId, input.stripeRefundId);
        }
        throw e;
      }
    });
  }

  /** Gives the payment's row that has no refund id the id of this refund, unless another row has it. */
  private async adoptRowWithoutRefundId(
    tx: Pick<Database, "update">,
    input: PaymentRefundReconcileInput,
    now: Date,
  ): Promise<void> {
    await tx
      .update(paymentRefundReconcile)
      .set({ stripeRefundId: input.stripeRefundId, updatedAt: now })
      .where(
        and(
          eq(paymentRefundReconcile.paymentId, input.paymentId),
          isNull(paymentRefundReconcile.stripeRefundId),
          sql`NOT EXISTS (
            SELECT 1 FROM ${paymentRefundReconcile} other
            WHERE other.payment_id = ${input.paymentId} AND other.stripe_refund_id = ${input.stripeRefundId}
          )`,
        ),
      );
  }

  async listPending(limit: number): Promise<PaymentRefundReconcileRow[]> {
    const rows = await this.db
      .select()
      .from(paymentRefundReconcile)
      .where(
        and(
          isNull(paymentRefundReconcile.reconciledAt),
          lt(paymentRefundReconcile.attempts, PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS),
        ),
      )
      .orderBy(paymentRefundReconcile.createdAt)
      .limit(limit);
    return rows.map((row) => ({
      id: row.id,
      paymentId: row.paymentId,
      stripeRefundId: row.stripeRefundId,
      adminUserId: row.adminUserId,
      payload: row.payload as PaymentRefundReconcilePayload,
      attempts: row.attempts,
      lastError: row.lastError,
      reconciledAt: row.reconciledAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
  }

  async markReconciled(id: string): Promise<void> {
    await this.db
      .update(paymentRefundReconcile)
      .set({ reconciledAt: new Date(), updatedAt: new Date(), lastError: null })
      .where(eq(paymentRefundReconcile.id, id));
  }

  async markFailed(id: string, error: string, attempts: number): Promise<void> {
    await this.db
      .update(paymentRefundReconcile)
      .set({
        attempts,
        lastError: error,
        updatedAt: new Date(),
      })
      .where(eq(paymentRefundReconcile.id, id));
  }

  async listPendingStripeCaptureSync(limit: number) {
    const rows = await this.db
      .select({
        paymentId: paymentExternalRef.paymentId,
        amount: payment.amount,
      })
      .from(paymentExternalRef)
      .innerJoin(payment, eq(payment.id, paymentExternalRef.paymentId))
      .where(
        and(
          sql`${paymentExternalRef.xeroInvoiceId} IS NOT NULL`,
          isNull(paymentExternalRef.xeroPaymentId),
          eq(payment.status, "captured"),
        ),
      )
      .orderBy(paymentExternalRef.updatedAt)
      .limit(limit);
    return rows.map((r) => ({ paymentId: r.paymentId, amount: String(r.amount) }));
  }

  async listPaymentsMissingXeroInvoice(limit: number) {
    const rows = await this.db
      .select({
        paymentId: payment.id,
        lotId: payment.lotId,
        buyerId: payment.buyerId,
        amount: payment.amount,
      })
      .from(payment)
      .leftJoin(paymentExternalRef, eq(paymentExternalRef.paymentId, payment.id))
      .where(
        and(
          inArray(payment.status, ["pending", "authorized", "captured"]),
          isNull(paymentExternalRef.xeroInvoiceId),
        ),
      )
      .orderBy(payment.createdAt)
      .limit(limit);
    return rows.map((r) => ({
      paymentId: r.paymentId,
      lotId: r.lotId,
      buyerId: r.buyerId,
      amount: String(r.amount),
    }));
  }
}

export type PendingStripeCaptureSyncRow = {
  paymentId: string;
  amount: string;
};

export async function listPendingStripeCaptureSync(
  db: Database,
  limit: number,
): Promise<PendingStripeCaptureSyncRow[]> {
  return new DrizzlePaymentRefundReconcileRepository(db).listPendingStripeCaptureSync(limit);
}

export type MissingXeroInvoiceRow = {
  paymentId: string;
  lotId: string;
  buyerId: string;
  amount: string;
};

/**
 * Settleable payments (pending / authorized / captured) that have no Xero ACCREC invoice yet —
 * either no `payment_external_ref` row at all (Xero was disconnected when checkout ran, so the
 * provider returned before inserting a pending row) or a row without an `xeroInvoiceId`.
 *
 * Payment-driven LEFT JOIN (not external-ref-driven) so payments created while Xero was fully
 * down are still picked up. Drained by the `retry-xero-invoice-creation` cron.
 */
export async function listPaymentsMissingXeroInvoice(
  db: Database,
  limit: number,
): Promise<MissingXeroInvoiceRow[]> {
  return new DrizzlePaymentRefundReconcileRepository(db).listPaymentsMissingXeroInvoice(limit);
}
