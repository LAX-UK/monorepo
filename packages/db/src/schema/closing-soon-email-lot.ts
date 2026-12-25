import { index, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { lot } from "./lots.js";

/**
 * One row per lot a person has been emailed about in a "closing soon" email, whether the lot led
 * the email or sat in its list. It is the durable once-only guard for the lots of a digest, which
 * the email outbox key (the lead lot's only) cannot be. Append-only; a row goes with its person or
 * lot.
 */
export const closingSoonEmailLot = pgTable(
  "closing_soon_email_lot",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lotId: uuid("lot_id")
      .notNull()
      .references(() => lot.id, { onDelete: "cascade" }),
    /** The outbox key of the email that covered the lot (its lead lot's key). */
    emailKey: text("email_key").notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: "closing_soon_email_lot_pk", columns: [table.userId, table.lotId] }),
    index("closing_soon_email_lot_lot_idx").on(table.lotId),
  ],
);
