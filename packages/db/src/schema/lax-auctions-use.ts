import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * One row per person who has used LAX Auctions (migration 0427): when their account was created
 * during a LAX Auctions sign-in, and the first and latest time LAX Account signed them in there.
 * Keyed by the Identity subject id with no foreign key, because the joined event can arrive before
 * Bid has provisioned the profile; deletion is explicit and listed in the anonymisation policy.
 * Holds nothing else about the person: no address, device, third-party id or token.
 */
export const laxAuctionsUse = pgTable(
  "lax_auctions_use",
  {
    subjectId: text("subject_id").primaryKey().notNull(),
    joinedAt: timestamp("joined_at", { mode: "date", withTimezone: true }),
    firstSignedInAt: timestamp("first_signed_in_at", { mode: "date", withTimezone: true }),
    lastSignedInAt: timestamp("last_signed_in_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("lax_auctions_use_joined_idx")
      .on(table.joinedAt)
      .where(sql`${table.joinedAt} IS NOT NULL`),
    index("lax_auctions_use_first_signed_in_idx")
      .on(table.firstSignedInAt)
      .where(sql`${table.firstSignedInAt} IS NOT NULL`),
    check(
      "lax_auctions_use_has_fact",
      sql`${table.joinedAt} IS NOT NULL OR ${table.firstSignedInAt} IS NOT NULL`,
    ),
    check(
      "lax_auctions_use_sign_ins_together",
      sql`(${table.firstSignedInAt} IS NULL) = (${table.lastSignedInAt} IS NULL)`,
    ),
    check(
      "lax_auctions_use_sign_in_order",
      sql`${table.firstSignedInAt} IS NULL OR ${table.lastSignedInAt} >= ${table.firstSignedInAt}`,
    ),
  ],
);
