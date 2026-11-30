import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Staff choices for the LAX Bid home page that belong to no sale, one row per setting. Absent
 * means unset. The first is `selling_image`: the storage key of the still picture beside
 * "Thinking of selling?", shown only when no sold work or coming-up highlight can fill it.
 */
export const bidHomeSetting = pgTable("bid_home_setting", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedBy: text("updated_by"),
});
