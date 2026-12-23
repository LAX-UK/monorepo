import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { legalEntity } from "./legal-entities.js";
import { payment } from "./payments.js";
import { privateSaleDeal } from "./private-sale-deal.js";
import { saleSellerTerms } from "./sale-seller-terms.js";

export const legalEntityPayoutMethod = pgTable(
  "legal_entity_payout_method",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legalEntityId: uuid("legal_entity_id")
      .notNull()
      .references(() => legalEntity.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("stripe_connect"),
    stripeExternalAccountId: text("stripe_external_account_id"),
    isDefault: boolean("is_default").notNull().default(false),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
    retiredAt: timestamp("retired_at", { mode: "date", withTimezone: true }),
  },
  (table) => [
    uniqueIndex("legal_entity_payout_method_default_uidx")
      .on(table.legalEntityId)
      .where(sql`${table.isDefault} = true AND ${table.status} = 'active'`),
    check("legal_entity_payout_method_status_check", sql`${table.status} IN ('active', 'retired')`),
  ],
);

export const payout = pgTable(
  "payout",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legalEntityId: uuid("legal_entity_id")
      .notNull()
      .references(() => legalEntity.id, { onDelete: "restrict" }),
    periodStart: timestamp("period_start", { mode: "date", withTimezone: true }).notNull(),
    periodEnd: timestamp("period_end", { mode: "date", withTimezone: true }).notNull(),
    grossAmount: numeric("gross_amount", { precision: 18, scale: 2 }).notNull(),
    platformFee: numeric("platform_fee", { precision: 18, scale: 2 }).notNull(),
    stripeFee: numeric("stripe_fee", { precision: 18, scale: 2 }).notNull(),
    netAmount: numeric("net_amount", { precision: 18, scale: 2 }).notNull(),
    /**
     * The hammer, commission and VAT on commission of the lot sales on the payout, from their
     * seller-terms snapshots. Written together; empty on payouts made before payouts were paid
     * from the snapshot, which keep their stored figures.
     */
    hammerAmount: numeric("hammer_amount", { precision: 18, scale: 2 }),
    commissionAmount: numeric("commission_amount", { precision: 18, scale: 2 }),
    commissionVatAmount: numeric("commission_vat_amount", { precision: 18, scale: 2 }),
    currency: text("currency").notNull().default("GBP"),
    status: text("status").notNull().default("scheduled"),
    stripeTransferId: text("stripe_transfer_id").unique(),
    xeroBillId: text("xero_bill_id"),
    failureReason: text("failure_reason"),
    processedAt: timestamp("processed_at", { mode: "date", withTimezone: true }),
    /** public URL of cached PDF on Spaces (or local dev storage). */
    statementUrl: text("statement_url"),
    /** last terminal pdfkit / pipeline error after retries exhausted. */
    statementGenerationError: text("statement_generation_error"),
    /**
     * How a paid payout was paid: `stripe`, `outside_stripe`, or `none` when its net was zero and
     * nothing moved. Empty on payouts not classified yet; only a paid or reversed payout has one.
     */
    paidMethod: text("paid_method").$type<"stripe" | "outside_stripe" | "none">(),
    /** Why a `void` payout was closed with no money moved (for example "Payment undone"). */
    closedNote: text("closed_note"),
    /**
     * The moment the payout left `scheduled` (migration 0428); empty while it is open, and for a
     * payout that left before the column existed.
     */
    frozenAt: timestamp("frozen_at", { mode: "date", withTimezone: true }),
    /**
     * Whether the payout's Books bill is dated the day the payout was created (true) or the day it
     * was frozen (false). True for every payout that exists before the open-payout model, so a bill
     * already registered is rebuilt with the same dates; payouts made for that model are false.
     */
    billAtCreation: boolean("bill_at_creation").notNull().default(true),
    /**
     * 1 for the payout's own bill; higher once an earlier bill was cancelled before it was sent and
     * the payout is billed again under a new reference. Raised only by the reviewed backfill.
     */
    billVersion: integer("bill_version").notNull().default(1),
    /**
     * When staff last pressed pay or retry and the payout went to `sending` (migration 0432); a
     * sweeper reads it to find a send that stopped. Kept after the payout leaves `sending`: a payout that has it went through the per-line send.
     */
    sendRequestedAt: timestamp("send_requested_at", { mode: "date", withTimezone: true }),
    /** When the sweep last queued a stalled send again, and how many times (migration 0432). */
    sendRequeuedAt: timestamp("send_requeued_at", { mode: "date", withTimezone: true }),
    sendRequeueCount: integer("send_requeue_count").notNull().default(0),
    /** When a transfer had been unknown for a day (migration 0432); reset when `sending` is entered. */
    sendNeedsAttentionAt: timestamp("send_needs_attention_at", {
      mode: "date",
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("payout_entity_period_end_idx").on(table.legalEntityId, table.periodEnd),
    index("payout_status_period_end_idx").on(table.status, table.periodEnd),
    check("payout_period_coherence", sql`${table.periodEnd} > ${table.periodStart}`),
    check(
      "payout_accounting_integrity",
      sql`${table.netAmount} = ${table.grossAmount} - ${table.platformFee} - ${table.stripeFee}`,
    ),
    check("payout_currency_gbp", sql`${table.currency} = 'GBP'`),
    // Lets a statement name the payout and its seller together, so the two cannot disagree.
    uniqueIndex("payout_id_legal_entity_uidx").on(table.id, table.legalEntityId),
    check(
      "payout_seller_terms_totals_ck",
      sql`(${table.hammerAmount} IS NULL AND ${table.commissionAmount} IS NULL AND ${table.commissionVatAmount} IS NULL) OR (${table.hammerAmount} IS NOT NULL AND ${table.commissionAmount} IS NOT NULL AND ${table.commissionVatAmount} IS NOT NULL AND ${table.hammerAmount} >= 0 AND ${table.commissionAmount} >= 0 AND ${table.commissionVatAmount} >= 0)`,
    ),
    check(
      "payout_status_check",
      sql`${table.status} IN ('scheduled', 'sending', 'in_transit', 'paid', 'failed', 'reversed', 'clawback_pending', 'transfer_blocked', 'void')`,
    ),
    check(
      "payout_paid_method_check",
      sql`${table.paidMethod} IS NULL OR (${table.paidMethod} IN ('stripe', 'outside_stripe', 'none') AND ${table.status} IN ('paid', 'reversed'))`,
    ),
    // A seller has one open payout. Not applied from this declaration (nothing here runs
    // `drizzle-kit push`; only `generate` is scripted): migration 0429 creates it, guarded, where no
    // seller has two open payouts, and otherwise the backfill builds it once it has combined them.
    uniqueIndex("payout_one_open_per_seller_uidx")
      .on(table.legalEntityId)
      .where(sql`${table.status} = 'scheduled'`),
    check("payout_bill_version_check", sql`${table.billVersion} >= 1`),
    check(
      "payout_frozen_at_check",
      sql`${table.frozenAt} IS NULL OR ${table.status} <> 'scheduled'`,
    ),
  ],
);

export const payoutLine = pgTable(
  "payout_line",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** The payout the line is on; empty while the line is held for the seller's next payout. */
    payoutId: uuid("payout_id").references(() => payout.id, { onDelete: "cascade" }),
    paymentId: uuid("payment_id").references(() => payment.id, {
      onDelete: "restrict",
    }),
    /** The private sale deal a sale line settles, in place of a lot payment. */
    privateSaleDealId: uuid("private_sale_deal_id").references(() => privateSaleDeal.id, {
      onDelete: "restrict",
    }),
    /** The seller-terms snapshot a lot's sale line pays: the line's amount is its hammer. */
    sellerTermsId: uuid("seller_terms_id").references(() => saleSellerTerms.id, {
      onDelete: "restrict",
    }),
    /**
     * On a refund line: the buyer's refund, in pence, that the line answers for. The seller is
     * charged back only their share of it, so the line's amount alone cannot say how much of the
     * buyer's refund the seller's ledger has already taken into account. Zero or more on a line
     * charging a refund; negative on a line giving back a refund that failed (the buyer refund it
     * reverses, with an amount of zero or more). Lines are always added up with their sign.
     */
    buyerRefundPence: bigint("buyer_refund_pence", { mode: "number" }),
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
    kind: text("kind").notNull(),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "restrict",
    }),
    note: text("note"),
    /** Stripe event ID for webhook-originated lines (idempotency). */
    sourceEventId: text("source_event_id"),
    /** The London day the buyer's payment is dated, the day its hold ends, and the day the seller is to be paid by. */
    paidOn: date("paid_on", { mode: "string" }),
    clearedOn: date("cleared_on", { mode: "string" }),
    payBy: date("pay_by", { mode: "string" }),
    /**
     * A held line is on no payout: `payoutId` is empty and these say since when, why, what caused
     * it (a dispute, a buyer refund or a staff choice) and whose next payout it waits for.
     */
    heldAt: timestamp("held_at", { mode: "date", withTimezone: true }),
    heldReason: text("held_reason"),
    heldCause: text("held_cause").$type<"dispute" | "refund" | "staff" | "recovery">(),
    heldLegalEntityId: uuid("held_legal_entity_id").references(() => legalEntity.id, {
      onDelete: "restrict",
    }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("payout_line_payment_kind_uidx")
      .on(table.payoutId, table.paymentId, table.kind)
      .where(sql`${table.paymentId} IS NOT NULL`),
    uniqueIndex("payout_line_sale_payment_uidx")
      .on(table.paymentId)
      .where(sql`${table.kind} = 'sale' AND ${table.paymentId} IS NOT NULL`),
    // A deal is settled by one sale line, ever.
    uniqueIndex("payout_line_sale_deal_uidx")
      .on(table.privateSaleDealId)
      .where(sql`${table.kind} = 'sale' AND ${table.privateSaleDealId} IS NOT NULL`),
    uniqueIndex("payout_line_source_event_uidx")
      .on(table.payoutId, table.paymentId, table.kind, table.sourceEventId)
      .where(sql`${table.sourceEventId} IS NOT NULL`),
    check(
      "payout_line_adjustment_integrity",
      sql`(
        ${table.kind} != 'adjustment'
        OR (${table.createdByUserId} IS NOT NULL AND ${table.note} IS NOT NULL)
      )`,
    ),
    check(
      "payout_line_payment_required",
      sql`(
        ${table.kind} = 'adjustment'
        OR ${table.kind} IN ('refund', 'dispute', 'chargeback', 'reversal', 'recovery')
        OR ${table.paymentId} IS NOT NULL
        OR ${table.privateSaleDealId} IS NOT NULL
      )`,
    ),
    index("payout_line_seller_terms_idx")
      .on(table.sellerTermsId)
      .where(sql`${table.sellerTermsId} IS NOT NULL`),
    check(
      "payout_line_seller_terms_sale_ck",
      sql`${table.sellerTermsId} IS NULL OR (${table.kind} = 'sale' AND ${table.paymentId} IS NOT NULL)`,
    ),
    check(
      "payout_line_buyer_refund_ck",
      sql`${table.buyerRefundPence} IS NULL OR (${table.kind} = 'refund' AND (${table.buyerRefundPence} >= 0 OR ${table.amount} >= 0))`,
    ),
    // A line settles a lot payment or a deal, never both, and only a sale line settles a deal.
    check(
      "payout_line_one_subject",
      sql`(
        ${table.privateSaleDealId} IS NULL
        OR (${table.paymentId} IS NULL AND ${table.kind} = 'sale')
      )`,
    ),
    // A line is on a payout or held for the seller's next one, never both and never neither.
    check(
      "payout_line_location_ck",
      sql`(${table.payoutId} IS NOT NULL AND ${table.heldAt} IS NULL AND ${table.heldReason} IS NULL AND ${table.heldCause} IS NULL AND ${table.heldLegalEntityId} IS NULL) OR (${table.payoutId} IS NULL AND ${table.heldAt} IS NOT NULL AND ${table.heldReason} IS NOT NULL AND ${table.heldCause} IS NOT NULL AND ${table.heldCause} IN ('dispute', 'refund', 'staff', 'recovery') AND ${table.heldLegalEntityId} IS NOT NULL)`,
    ),
    check(
      "payout_line_clearing_dates_ck",
      sql`(${table.payBy} IS NULL OR (${table.paidOn} IS NOT NULL AND ${table.clearedOn} IS NOT NULL)) AND (${table.paidOn} IS NULL OR ${table.clearedOn} IS NULL OR ${table.clearedOn} >= ${table.paidOn})`,
    ),
    // Held rows have no payout, so the indexes above cannot see them: they are keyed by seller.
    // The source-event index is NULLS NOT DISTINCT in the database (Postgres 16), so a held line
    // with no payment is also kept to one per event; drizzle cannot declare that on an index.
    uniqueIndex("payout_line_held_payment_kind_uidx")
      .on(table.heldLegalEntityId, table.paymentId, table.kind)
      .where(sql`${table.payoutId} IS NULL AND ${table.paymentId} IS NOT NULL`),
    uniqueIndex("payout_line_held_source_event_uidx")
      .on(table.heldLegalEntityId, table.paymentId, table.kind, table.sourceEventId)
      .where(sql`${table.payoutId} IS NULL AND ${table.sourceEventId} IS NOT NULL`),
  ],
);

export const legalEntityPayoutMethodRelations = relations(legalEntityPayoutMethod, ({ one }) => ({
  legalEntity: one(legalEntity, {
    fields: [legalEntityPayoutMethod.legalEntityId],
    references: [legalEntity.id],
  }),
}));

export const payoutRelations = relations(payout, ({ one, many }) => ({
  legalEntity: one(legalEntity, {
    fields: [payout.legalEntityId],
    references: [legalEntity.id],
  }),
  lines: many(payoutLine),
}));

export const payoutLineRelations = relations(payoutLine, ({ one }) => ({
  payout: one(payout, {
    fields: [payoutLine.payoutId],
    references: [payout.id],
  }),
  payment: one(payment, {
    fields: [payoutLine.paymentId],
    references: [payment.id],
  }),
  createdBy: one(user, {
    fields: [payoutLine.createdByUserId],
    references: [user.id],
  }),
}));
