import type { Database } from "@auction/db";
import { payment, paymentExternalRef, paymentRefundReconcile } from "@auction/db/schema";
import { and, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import {
  type IPaymentRefundReconcileRepository,
  PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS,
  type PaymentRefundReconcileInput,
  type PaymentRefundReconcilePayload,
  type PaymentRefundReconcileRow,
} from "../interfaces/payment-refund-reconcile.repository.js";

export class DrizzlePaymentRefundReconcileRepository implements IPaymentRefundReconcileRepository {
  constructor(private readonly db: Database) {}

  async enqueue(input: PaymentRefundReconcileInput): Promise<void> {
    await this.upsert(input, { lastError: null });
  }

  async flagStopped(input: PaymentRefundReconcileInput & { error: string }): Promise<void> {
    await this.upsert(input, {
      reconciledAt: null,
      attempts: PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS,
      lastError: input.error,
    });
  }

  /**
   * One statement: inserts the row, or updates the one this payment and Stripe refund already
   * have (a refund with an id is keyed by payment and id, one without by payment alone). `state`
   * is what the row holds beyond the refund itself, on insert and on update alike.
   */
  private async upsert(
    input: PaymentRefundReconcileInput,
    state: Partial<
      Pick<typeof paymentRefundReconcile.$inferInsert, "reconciledAt" | "attempts" | "lastError">
    >,
  ): Promise<void> {
    const now = new Date();
    const refund = {
      adminUserId: input.adminUserId,
      payload: input.payload,
      updatedAt: now,
      ...state,
    };
    const insert = this.db.insert(paymentRefundReconcile).values({
      paymentId: input.paymentId,
      stripeRefundId: input.stripeRefundId,
      createdAt: now,
      ...refund,
    });
    if (input.stripeRefundId === null) {
      await insert.onConflictDoUpdate({
        target: [paymentRefundReconcile.paymentId],
        targetWhere: isNull(paymentRefundReconcile.stripeRefundId),
        set: refund,
      });
      return;
    }
    await insert.onConflictDoUpdate({
      target: [paymentRefundReconcile.paymentId, paymentRefundReconcile.stripeRefundId],
      targetWhere: isNotNull(paymentRefundReconcile.stripeRefundId),
      set: refund,
    });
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
