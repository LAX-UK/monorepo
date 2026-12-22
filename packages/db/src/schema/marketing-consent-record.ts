import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";

/**
 * The marketing choice a person made in their browser when they started one action (a payment, a
 * payment group, a private sale payment or an identity check), kept so the server event that
 * finishes the action can be sent only when that choice was yes (migration 0444). One row per
 * action: starting the same action again replaces the row, and a later "no" revokes it.
 * Holds the cookie version, when it was chosen, whether Marketing was offered, and the Meta
 * browser identifiers from that browser. No IP address, user agent or page URL.
 */
export const marketingConsentRecord = pgTable(
  "marketing_consent_record",
  {
    id: uuid("id").primaryKey().notNull().defaultRandom(),
    subjectId: text("subject_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** 'payment' | 'payment_group' | 'private_sale_payment' | 'kyc_session' */
    actionKind: text("action_kind").notNull(),
    actionId: text("action_id").notNull(),
    /** The consent cookie's `v`. */
    consentVersion: integer("consent_version").notNull(),
    /** The consent cookie's `ts`. */
    consentChosenAt: timestamp("consent_chosen_at", { mode: "date", withTimezone: true }).notNull(),
    marketingOffered: boolean("marketing_offered").notNull(),
    fbp: text("fbp"),
    fbc: text("fbc"),
    capturedAt: timestamp("captured_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { mode: "date", withTimezone: true }),
    /** 'denied_on_restart' | 'withdrawn' | 'erased' */
    revokedReason: text("revoked_reason"),
    /** Set when a conversion was staged from the record. */
    usedAt: timestamp("used_at", { mode: "date", withTimezone: true }),
  },
  (table) => [
    unique("marketing_consent_record_action_key").on(table.actionKind, table.actionId),
    index("marketing_consent_record_open_subject_idx")
      .on(table.subjectId)
      .where(sql`${table.revokedAt} IS NULL`),
    index("marketing_consent_record_captured_at_idx").on(table.capturedAt),
  ],
);
