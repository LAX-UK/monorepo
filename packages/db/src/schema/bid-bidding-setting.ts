import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth.js";

/** The key of the platform default bid ceiling in `bid_bidding_setting`. */
export const BID_CEILING_DEFAULT_SETTING_KEY = "bid_ceiling_default";

/**
 * Platform bidding settings as key and value (migration 0449). Today one key, the platform default
 * bid ceiling, seeded at 100000000.00. Changed only by an administrator, through a later release.
 */
export const bidBiddingSetting = pgTable("bid_bidding_setting", {
  key: text("key").primaryKey().notNull(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

/**
 * One row for each large-bid confirmation token that has been used (migration 0449). The primary
 * key makes a token single-use, even when two requests race. Rows are purged after 30 days.
 */
export const bidLargeConfirmationUse = pgTable(
  "bid_large_confirmation_use",
  {
    tokenId: text("token_id").primaryKey().notNull(),
    usedAt: timestamp("used_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("bid_large_confirmation_use_used_at_idx").on(table.usedAt)],
);
