import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { legalEntity } from "./legal-entities.js";
import { payout, payoutLine } from "./payouts.js";

/**
 * One money movement towards a payout (migration 0426): a Stripe transfer for one sale line (or
 * the one transfer for approved extra payments), or a payment recorded by hand. A payout paid
 * before this table existed has one `legacy` row for its whole net, not tied to a line. A recorded
 * payment that is undone keeps its row, voided.
 */
export const payoutDisbursement = pgTable(
  "payout_disbursement",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    payoutId: uuid("payout_id")
      .notNull()
      .references(() => payout.id, { onDelete: "restrict" }),
    method: text("method").$type<"stripe" | "outside_stripe">().notNull(),
    status: text("status").$type<"pending" | "created" | "failed" | "outcome_unknown">().notNull(),
    /** The sale line a Stripe transfer pays; empty for the extra-payments transfer and hand payments. */
    lineId: uuid("line_id").references(() => payoutLine.id, { onDelete: "restrict" }),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("GBP"),
    attempt: integer("attempt").notNull().default(1),
    idempotencyKey: text("idempotency_key"),
    stripeTransferId: text("stripe_transfer_id"),
    sourceChargeId: text("source_charge_id"),
    /** How much of this transfer Stripe has taken back, in pence. */
    reversedAmountMinor: bigint("reversed_amount_minor", { mode: "number" }).notNull().default(0),
    failureReason: text("failure_reason"),
    /** When Stripe's `transfer.created` event confirmed the transfer (migration 0432). */
    stripeConfirmedAt: timestamp("stripe_confirmed_at", { mode: "date", withTimezone: true }),
    legacy: boolean("legacy").notNull().default(false),
    /** A payment by hand: when, how, what reference, from which LAX account, and the proof. */
    paidOn: date("paid_on", { mode: "string" }),
    outsideMethod: text("outside_method").$type<"bank_transfer" | "cheque" | "other">(),
    outsideMethodOther: text("outside_method_other"),
    reference: text("reference"),
    paidFromAccount: text("paid_from_account"),
    proofObjectKey: text("proof_object_key"),
    bankDetailsChecked: boolean("bank_details_checked").notNull().default(false),
    reason: text("reason"),
    note: text("note"),
    recordedByUserId: text("recorded_by_user_id").references(() => user.id, {
      onDelete: "restrict",
    }),
    confirmedAt: timestamp("confirmed_at", { mode: "date", withTimezone: true }),
    confirmedByUserId: text("confirmed_by_user_id").references(() => user.id, {
      onDelete: "restrict",
    }),
    voidedAt: timestamp("voided_at", { mode: "date", withTimezone: true }),
    voidedByUserId: text("voided_by_user_id").references(() => user.id, { onDelete: "restrict" }),
    voidReason: text("void_reason"),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("payout_disbursement_payout_idx").on(table.payoutId),
    uniqueIndex("payout_disbursement_transfer_uidx")
      .on(table.stripeTransferId)
      .where(sql`${table.stripeTransferId} IS NOT NULL`),
    uniqueIndex("payout_disbursement_idempotency_uidx")
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    // A line has at most one transfer that exists, is being created or may exist.
    uniqueIndex("payout_disbursement_line_live_uidx")
      .on(table.lineId)
      .where(
        sql`${table.method} = 'stripe' AND ${table.lineId} IS NOT NULL AND ${table.status} IN ('pending', 'created', 'outcome_unknown')`,
      ),
    // A payout has at most one Stripe transfer for approved extra payments (no sale line).
    uniqueIndex("payout_disbursement_extra_live_uidx")
      .on(table.payoutId)
      .where(
        sql`${table.method} = 'stripe' AND ${table.lineId} IS NULL AND NOT ${table.legacy} AND ${table.status} IN ('pending', 'created', 'outcome_unknown')`,
      ),
    // A payout has at most one payment by hand in force.
    uniqueIndex("payout_disbursement_outside_live_uidx")
      .on(table.payoutId)
      .where(sql`${table.method} = 'outside_stripe' AND ${table.voidedAt} IS NULL`),
    uniqueIndex("payout_disbursement_legacy_uidx").on(table.payoutId).where(sql`${table.legacy}`),
    check("payout_disbursement_method_check", sql`${table.method} IN ('stripe', 'outside_stripe')`),
    check(
      "payout_disbursement_status_check",
      sql`${table.status} IN ('pending', 'created', 'failed', 'outcome_unknown')`,
    ),
    check("payout_disbursement_amount_check", sql`${table.amountMinor} >= 0`),
    check("payout_disbursement_currency_gbp", sql`${table.currency} = 'GBP'`),
    check("payout_disbursement_attempt_check", sql`${table.attempt} >= 1`),
    check(
      "payout_disbursement_reversed_check",
      sql`${table.reversedAmountMinor} >= 0 AND ${table.reversedAmountMinor} <= ${table.amountMinor}`,
    ),
    check(
      "payout_disbursement_stripe_fields_check",
      sql`${table.method} = 'stripe' OR (${table.stripeTransferId} IS NULL AND ${table.sourceChargeId} IS NULL AND ${table.idempotencyKey} IS NULL AND ${table.lineId} IS NULL AND ${table.reversedAmountMinor} = 0)`,
    ),
    check(
      "payout_disbursement_outside_fields_check",
      sql`${table.method} = 'outside_stripe' OR (${table.paidOn} IS NULL AND ${table.outsideMethod} IS NULL AND ${table.outsideMethodOther} IS NULL AND ${table.reference} IS NULL AND ${table.paidFromAccount} IS NULL AND ${table.proofObjectKey} IS NULL AND ${table.bankDetailsChecked} = false AND ${table.reason} IS NULL AND ${table.voidedAt} IS NULL AND ${table.voidedByUserId} IS NULL AND ${table.voidReason} IS NULL)`,
    ),
    check(
      "payout_disbursement_proof_key_check",
      sql`${table.proofObjectKey} IS NULL OR (${table.proofObjectKey} ~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$' AND ${table.proofObjectKey} !~ '\\.\\.')`,
    ),
    check(
      "payout_disbursement_outside_method_check",
      sql`${table.outsideMethod} IS NULL OR ${table.outsideMethod} IN ('bank_transfer', 'cheque', 'other')`,
    ),
    check(
      "payout_disbursement_outside_recorded_check",
      sql`${table.method} <> 'outside_stripe' OR ${table.legacy} OR COALESCE(${table.status} = 'created' AND ${table.paidOn} IS NOT NULL AND ${table.outsideMethod} IS NOT NULL AND (${table.outsideMethod} <> 'other' OR char_length(btrim(${table.outsideMethodOther})) BETWEEN 1 AND 60) AND char_length(${table.reference}) BETWEEN 3 AND 100 AND ${table.paidFromAccount} IS NOT NULL AND ${table.bankDetailsChecked} AND ${table.recordedByUserId} IS NOT NULL AND (${table.note} IS NULL OR char_length(${table.note}) <= 500), false)`,
    ),
    check(
      "payout_disbursement_voided_check",
      sql`(${table.voidedAt} IS NULL) = (${table.voidReason} IS NULL) AND (${table.voidedByUserId} IS NULL OR ${table.voidedAt} IS NOT NULL)`,
    ),
    check(
      "payout_disbursement_confirmed_check",
      sql`(${table.confirmedAt} IS NULL) = (${table.confirmedByUserId} IS NULL)`,
    ),
  ],
);

/**
 * One reversal Stripe made of a transfer (migration 0431), known by Stripe's reversal ID. The ID is
 * unique across every transfer, so a reversal is recorded once however many times, in whatever
 * order, Stripe reports it. The credit line it put on the seller's ledger carries the same ID as its
 * `source_event_id`.
 */
export const payoutDisbursementReversal = pgTable(
  "payout_disbursement_reversal",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    disbursementId: uuid("disbursement_id")
      .notNull()
      .references(() => payoutDisbursement.id, { onDelete: "restrict" }),
    stripeReversalId: text("stripe_reversal_id").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    /** The Stripe event that reported it; empty when staff asked Stripe for it. */
    stripeEventId: text("stripe_event_id"),
    /** The staff member who asked for it; empty when Stripe or the seller's bank made it. */
    requestedByUserId: text("requested_by_user_id").references(() => user.id, {
      onDelete: "restrict",
    }),
    /** Counted in the transfer's total before reversals were recorded one by one: no credit was made. */
    legacy: boolean("legacy").notNull().default(false),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("payout_disbursement_reversal_stripe_uidx").on(table.stripeReversalId),
    index("payout_disbursement_reversal_disbursement_idx").on(table.disbursementId),
    check("payout_disbursement_reversal_amount_check", sql`${table.amountMinor} > 0`),
  ],
);

/**
 * Staff asking Stripe to reverse part of a transfer (migration 0431). The request is written, and
 * what it will clear is reserved against what the seller owes, before Stripe is asked; it is
 * settled when the reversal is recorded, or cancelled if Stripe refuses. Its idempotency key is the
 * one sent to Stripe, so asking again for the same thing finds the same request.
 */
export const payoutReversalRequest = pgTable(
  "payout_reversal_request",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    disbursementId: uuid("disbursement_id")
      .notNull()
      .references(() => payoutDisbursement.id, { onDelete: "restrict" }),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    requestedByUserId: text("requested_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").$type<"open" | "settled" | "cancelled">().notNull().default("open"),
    stripeReversalId: text("stripe_reversal_id"),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
    settledAt: timestamp("settled_at", { mode: "date", withTimezone: true }),
  },
  (table) => [
    uniqueIndex("payout_reversal_request_key_uidx").on(table.idempotencyKey),
    index("payout_reversal_request_disbursement_idx").on(table.disbursementId),
    check("payout_reversal_request_amount_check", sql`${table.amountMinor} > 0`),
    check(
      "payout_reversal_request_status_check",
      sql`${table.status} IN ('open', 'settled', 'cancelled') AND ((${table.status} = 'open') = (${table.settledAt} IS NULL)) AND (${table.status} <> 'settled' OR ${table.stripeReversalId} IS NOT NULL)`,
    ),
  ],
);

/**
 * Money a seller paid back by other means than a Stripe reversal, recorded by staff (migration
 * 0431): when it arrived, how, and under what reference. It clears what the seller owes on their
 * open payout through one credit line, whose `source_event_id` is `recovery:` and this row's ID. A
 * reference is recorded once per seller.
 */
export const payoutRecovery = pgTable(
  "payout_recovery",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legalEntityId: uuid("legal_entity_id")
      .notNull()
      .references(() => legalEntity.id, { onDelete: "restrict" }),
    payoutId: uuid("payout_id")
      .notNull()
      .references(() => payout.id, { onDelete: "restrict" }),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    receivedOn: date("received_on", { mode: "string" }).notNull(),
    method: text("method").$type<"bank_transfer" | "cheque" | "other">().notNull(),
    methodOther: text("method_other"),
    reference: text("reference").notNull(),
    note: text("note"),
    recordedByUserId: text("recorded_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("payout_recovery_reference_uidx").on(
      table.legalEntityId,
      sql`lower(${table.reference})`,
    ),
    index("payout_recovery_payout_idx").on(table.payoutId),
    check("payout_recovery_amount_check", sql`${table.amountMinor} > 0`),
    check(
      "payout_recovery_method_check",
      sql`${table.method} IN ('bank_transfer', 'cheque', 'other') AND (${table.method} <> 'other' OR COALESCE(char_length(btrim(${table.methodOther})) BETWEEN 1 AND 60, false)) AND (${table.method} = 'other' OR ${table.methodOther} IS NULL)`,
    ),
    check(
      "payout_recovery_reference_check",
      sql`char_length(${table.reference}) BETWEEN 3 AND 100 AND (${table.note} IS NULL OR char_length(${table.note}) <= 500)`,
    ),
  ],
);

/**
 * A second person's approval (migration 0426): of a payment, for the way of paying it was given
 * for and the figures it was given for, or of one positive adjustment line. The approver is never
 * the requester. A payment approval is open until it is withdrawn or used (`consumed_at`).
 */
export const payoutApproval = pgTable(
  "payout_approval",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    payoutId: uuid("payout_id")
      .notNull()
      .references(() => payout.id, { onDelete: "restrict" }),
    kind: text("kind").$type<"payment" | "adjustment">().notNull(),
    method: text("method").$type<"stripe" | "outside_stripe">(),
    /** The adjustment line an adjustment approval is for. */
    lineId: uuid("line_id").references(() => payoutLine.id, { onDelete: "restrict" }),
    approvedNetMinor: bigint("approved_net_minor", { mode: "number" }),
    approvedLineIds: uuid("approved_line_ids").array(),
    requestedByUserId: text("requested_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    requestedAt: timestamp("requested_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "restrict",
    }),
    approvedAt: timestamp("approved_at", { mode: "date", withTimezone: true }),
    /** The London day of the approval, from which an outside-Stripe approval's window runs. */
    approvedOn: date("approved_on", { mode: "string" }),
    withdrawnByUserId: text("withdrawn_by_user_id").references(() => user.id, {
      onDelete: "restrict",
    }),
    withdrawnAt: timestamp("withdrawn_at", { mode: "date", withTimezone: true }),
    withdrawnReason: text("withdrawn_reason"),
    consumedAt: timestamp("consumed_at", { mode: "date", withTimezone: true }),
  },
  (table) => [
    index("payout_approval_payout_idx").on(table.payoutId),
    // One open payment approval per payout, whatever the way of paying.
    uniqueIndex("payout_approval_payment_open_uidx")
      .on(table.payoutId)
      .where(
        sql`${table.kind} = 'payment' AND ${table.withdrawnAt} IS NULL AND ${table.consumedAt} IS NULL`,
      ),
    uniqueIndex("payout_approval_adjustment_open_uidx")
      .on(table.lineId)
      .where(sql`${table.kind} = 'adjustment' AND ${table.withdrawnAt} IS NULL`),
    check("payout_approval_kind_check", sql`${table.kind} IN ('payment', 'adjustment')`),
    check(
      "payout_approval_method_check",
      sql`(${table.kind} = 'payment' AND ${table.method} IS NOT NULL AND ${table.method} IN ('stripe', 'outside_stripe') AND ${table.lineId} IS NULL AND ${table.approvedNetMinor} IS NOT NULL AND ${table.approvedLineIds} IS NOT NULL) OR (${table.kind} = 'adjustment' AND ${table.method} IS NULL AND ${table.lineId} IS NOT NULL AND ${table.approvedNetMinor} IS NULL AND ${table.approvedLineIds} IS NULL)`,
    ),
    check(
      "payout_approval_decision_check",
      sql`(${table.approvedByUserId} IS NULL) = (${table.approvedAt} IS NULL) AND (${table.approvedOn} IS NULL) = (${table.approvedAt} IS NULL) AND (${table.approvedByUserId} IS NULL OR ${table.approvedByUserId} <> ${table.requestedByUserId})`,
    ),
    check(
      "payout_approval_withdrawn_check",
      sql`(${table.withdrawnAt} IS NULL) = (${table.withdrawnByUserId} IS NULL) AND (${table.withdrawnAt} IS NULL) = (${table.withdrawnReason} IS NULL)`,
    ),
    check(
      "payout_approval_consumed_check",
      sql`${table.consumedAt} IS NULL OR (${table.approvedAt} IS NOT NULL AND ${table.withdrawnAt} IS NULL)`,
    ),
  ],
);

/**
 * How one seller is paid (migration 0426): with Stripe or outside it, and whether automatic
 * payouts include them. No row means the defaults: with Stripe, not automatic. A seller paid
 * outside Stripe is never automatic.
 */
export const payoutSellerPreference = pgTable(
  "payout_seller_preference",
  {
    legalEntityId: uuid("legal_entity_id")
      .primaryKey()
      .references(() => legalEntity.id, { onDelete: "cascade" }),
    payMethod: text("pay_method").$type<"stripe" | "outside_stripe">().notNull().default("stripe"),
    automatic: boolean("automatic").notNull().default(false),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "payout_seller_preference_pay_method_check",
      sql`${table.payMethod} IN ('stripe', 'outside_stripe')`,
    ),
    check(
      "payout_seller_preference_automatic_check",
      sql`NOT ${table.automatic} OR ${table.payMethod} = 'stripe'`,
    ),
  ],
);

/**
 * An issued payout statement (migration 0426): its own numbered, never-changed document, kept in
 * private storage under `storageKey` (a key, never a URL) and served only through the API to the
 * seller it belongs to and to staff. A change to a paid payout creates a new statement that names
 * the one it relates to. A trigger refuses every update and delete.
 */
export const payoutStatement = pgTable(
  "payout_statement",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    payoutId: uuid("payout_id").notNull(),
    /** The seller the statement belongs to (always the payout's own): who may open it. */
    legalEntityId: uuid("legal_entity_id")
      .notNull()
      .references(() => legalEntity.id, { onDelete: "restrict" }),
    statementNumber: text("statement_number").notNull(),
    storageKey: text("storage_key").notNull(),
    relatesToStatementId: uuid("relates_to_statement_id"),
    issuedAt: timestamp("issued_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "payout_statement_payout_seller_fk",
      columns: [table.payoutId, table.legalEntityId],
      foreignColumns: [payout.id, payout.legalEntityId],
    }).onDelete("restrict"),
    unique("payout_statement_id_payout_uq").on(table.id, table.payoutId),
    foreignKey({
      name: "payout_statement_relates_to_same_payout_fk",
      columns: [table.relatesToStatementId, table.payoutId],
      foreignColumns: [table.id, table.payoutId],
    }).onDelete("restrict"),
    unique("payout_statement_number_uq").on(table.statementNumber),
    index("payout_statement_payout_idx").on(table.payoutId),
    index("payout_statement_entity_idx").on(table.legalEntityId, table.issuedAt),
    // One original statement per payout; later ones relate to an earlier one.
    uniqueIndex("payout_statement_original_uidx")
      .on(table.payoutId)
      .where(sql`${table.relatesToStatementId} IS NULL`),
    check("payout_statement_number_check", sql`char_length(btrim(${table.statementNumber})) > 0`),
    check(
      "payout_statement_storage_key_check",
      sql`${table.storageKey} ~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$' AND ${table.storageKey} !~ '\\.\\.'`,
    ),
  ],
);
