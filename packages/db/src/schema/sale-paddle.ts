import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { saleRegistration } from "./sale-registration.js";
import { sale } from "./sales.js";

/**
 * Every paddle number ever held in a sale (migration 0424). The primary key is what makes "a
 * number never passes to a second bidder in the same sale" a database guarantee; the registration's
 * `paddle_number` stays the current number. A row is released when its holder gives the number up,
 * and stays. The registration link is nulled if the registration is deleted, so the number still
 * counts as used and the row holds no personal data.
 */
export const salePaddle = pgTable(
  "sale_paddle",
  {
    saleId: uuid("sale_id")
      .notNull()
      .references(() => sale.id, { onDelete: "cascade" }),
    paddleNumber: integer("paddle_number").notNull(),
    registrationId: uuid("registration_id").references(() => saleRegistration.id, {
      onDelete: "set null",
    }),
    assignedAt: timestamp("assigned_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
    releasedAt: timestamp("released_at", { mode: "date", withTimezone: true }),
    releasedReason: text("released_reason"),
  },
  (table) => [
    primaryKey({ columns: [table.saleId, table.paddleNumber] }),
    index("sale_paddle_registration_idx").on(table.registrationId),
    uniqueIndex("sale_paddle_held_registration_uidx")
      .on(table.registrationId)
      .where(sql`${table.registrationId} IS NOT NULL AND ${table.releasedAt} IS NULL`),
    check("sale_paddle_number_check", sql`${table.paddleNumber} BETWEEN 1 AND 99999`),
    check(
      "sale_paddle_released_check",
      sql`(${table.releasedAt} IS NULL) = (${table.releasedReason} IS NULL)`,
    ),
  ],
);
