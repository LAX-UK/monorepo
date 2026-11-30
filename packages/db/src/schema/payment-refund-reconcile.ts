import { relations, sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { payment } from "./payments.js";

/**
 * Durable queue when Stripe refund succeeded but local DB persist failed, and the record of a
 * refund that cannot be recorded (finance settles it by hand). One row per payment and Stripe
 * refund; a refund with no Stripe refund id has one row per payment.
 */
export const paymentRefundReconcile = pgTable(
  "payment_refund_reconcile",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    // The old one-row-per-payment key stays until the migration after 0421 drops it (the running
    // release still needs it); the two partial unique indexes below are the key going forward.
    paymentId: uuid("payment_id")
      .notNull()
      .unique()
      .references(() => payment.id, { onDelete: "cascade" }),
    stripeRefundId: text("stripe_refund_id"),
    adminUserId: text("admin_user_id"),
    payload: jsonb("payload").notNull(),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    reconciledAt: timestamp("reconciled_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("payment_refund_reconcile_payment_refund_uidx")
      .on(table.paymentId, table.stripeRefundId)
      .where(sql`${table.stripeRefundId} IS NOT NULL`),
    uniqueIndex("payment_refund_reconcile_payment_no_refund_uidx")
      .on(table.paymentId)
      .where(sql`${table.stripeRefundId} IS NULL`),
    index("payment_refund_reconcile_pending_idx")
      .on(table.createdAt)
      .where(sql`${table.reconciledAt} IS NULL`),
  ],
);

export const paymentRefundReconcileRelations = relations(paymentRefundReconcile, ({ one }) => ({
  payment: one(payment, {
    fields: [paymentRefundReconcile.paymentId],
    references: [payment.id],
  }),
}));
