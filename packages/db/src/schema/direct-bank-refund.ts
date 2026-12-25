import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { accountingDocument } from "./accounting.js";
import { user } from "./auth.js";
import { payment } from "./payments.js";

/**
 * The known sending (source) account of a bank payment (migration 0447). The full account number
 * is held here and nowhere else, only as an AES-256-GCM envelope (`v1:`) the API seals and opens;
 * api_app alone reads it, and no log or response carries it. A correction is a new row that
 * supersedes the old one, so the history of who named which account stays.
 */
export const paymentBankSource = pgTable(
  "payment_bank_source",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payment.id, { onDelete: "restrict" }),
    sortCode: text("sort_code").notNull(),
    /** The sealed account number (`v1:` envelope). Digits are validated in the domain before sealing. */
    accountNumberSealed: text("account_number_sealed").notNull(),
    /** The last four digits, written from the number that was sealed. */
    accountLast4: text("account_last4").notNull(),
    recordedBy: text("recorded_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    /** The row this one corrects. */
    supersedesId: uuid("supersedes_id").references((): AnyPgColumn => paymentBankSource.id, {
      onDelete: "restrict",
    }),
    /** When a later row corrected this one; null while it is the payment's current account. */
    supersededAt: timestamp("superseded_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("payment_bank_source_current_uidx")
      .on(table.paymentId)
      .where(sql`${table.supersededAt} is null`),
    index("payment_bank_source_payment_idx").on(table.paymentId),
    unique("payment_bank_source_supersedes_uq").on(table.supersedesId),
    unique("payment_bank_source_destination_uq").on(table.id, table.sortCode, table.accountLast4),
    check("payment_bank_source_sort_code_check", sql`${table.sortCode} ~ '^[0-9]{6}$'`),
    check("payment_bank_source_last4_check", sql`${table.accountLast4} ~ '^[0-9]{4}$'`),
    check("payment_bank_source_sealed_check", sql`${table.accountNumberSealed} like 'v1:%'`),
  ],
);

/**
 * A refund paid outside Stripe to the account the money came from (migration 0447): requested by
 * one staff member, approved by a different one, then recorded against the cancelling credit note.
 * The destination is the source row's sort code and last four digits, held by a composite foreign
 * key, so it cannot name another account.
 */
export const directBankRefund = pgTable(
  "direct_bank_refund",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    idempotencyKey: text("idempotency_key").notNull(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payment.id, { onDelete: "restrict" }),
    bankSourceId: uuid("bank_source_id").notNull(),
    sortCode: text("sort_code").notNull(),
    accountLast4: text("account_last4").notNull(),
    creditNoteDocumentId: uuid("credit_note_document_id")
      .notNull()
      .references(() => accountingDocument.id, { onDelete: "restrict" }),
    creditNoteReference: text("credit_note_reference").notNull(),
    amountPence: integer("amount_pence").notNull(),
    reason: text("reason").notNull(),
    status: text("status")
      .$type<"requested" | "approved" | "recorded" | "withdrawn">()
      .notNull()
      .default("requested"),
    requestedBy: text("requested_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    approvedBy: text("approved_by").references(() => user.id, { onDelete: "restrict" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    paidOn: date("paid_on", { mode: "string" }),
    recordedBy: text("recorded_by").references(() => user.id, { onDelete: "restrict" }),
    recordedAt: timestamp("recorded_at", { withTimezone: true }),
    withdrawnBy: text("withdrawn_by").references(() => user.id, { onDelete: "restrict" }),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    booksOutcome: text("books_outcome").$type<"refunded" | "already_refunded" | "rejected">(),
    booksSettledAt: timestamp("books_settled_at", { withTimezone: true }),
    booksReason: text("books_reason"),
    booksRehearsal: boolean("books_rehearsal"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("direct_bank_refund_idempotency_key_uq").on(table.idempotencyKey),
    foreignKey({
      name: "direct_bank_refund_destination_fk",
      columns: [table.bankSourceId, table.sortCode, table.accountLast4],
      foreignColumns: [
        paymentBankSource.id,
        paymentBankSource.sortCode,
        paymentBankSource.accountLast4,
      ],
    }).onDelete("restrict"),
    uniqueIndex("direct_bank_refund_credit_note_uidx")
      .on(table.creditNoteDocumentId)
      .where(sql`${table.status} <> 'withdrawn'`),
    index("direct_bank_refund_status_idx").on(table.status, table.requestedAt),
    index("direct_bank_refund_payment_idx").on(table.paymentId),
    check("direct_bank_refund_amount_check", sql`${table.amountPence} > 0`),
    check(
      "direct_bank_refund_reason_check",
      sql`char_length(btrim(${table.reason})) between 10 and 1000`,
    ),
    check(
      "direct_bank_refund_status_check",
      sql`${table.status} in ('requested', 'approved', 'recorded', 'withdrawn')`,
    ),
    check(
      "direct_bank_refund_two_people_check",
      sql`${table.approvedBy} is null or ${table.approvedBy} <> ${table.requestedBy}`,
    ),
  ],
);

/** Append-only history of a direct bank refund, refusals included. Masked data only. */
export const directBankRefundAudit = pgTable(
  "direct_bank_refund_audit",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    refundId: uuid("refund_id").references(() => directBankRefund.id, { onDelete: "restrict" }),
    /** Set on the history of a payment's sending account. */
    paymentId: uuid("payment_id").references(() => payment.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key"),
    action: text("action")
      .$type<
        | "requested"
        | "approved"
        | "withdrawn"
        | "refused"
        | "recorded_in_books"
        | "books_refunded"
        | "books_rejected"
        | "source_recorded"
        | "source_superseded"
      >()
      .notNull(),
    actorId: text("actor_id").references(() => user.id, { onDelete: "restrict" }),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("direct_bank_refund_audit_refund_idx").on(table.refundId, table.id),
    index("direct_bank_refund_audit_payment_idx")
      .on(table.paymentId, table.id)
      .where(sql`${table.paymentId} is not null`),
  ],
);
