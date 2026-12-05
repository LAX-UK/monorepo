import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * The Bid company's own finance settings, one row per setting. `commission_vat_treatment` says
 * whether commission carries VAT (`standard`) or the company is not VAT-registered
 * (`not_registered`). A missing row means "not set", and seller payouts are held until it is.
 *
 * Payout settings (migration 0426) are rows too, with a database check on each key's value:
 * automatic payouts on or off and their weekday and time, the default way of paying, the four-eyes,
 * batch and automatic-cap amounts (pence), the recovery task age, the settlement period and the
 * pay-by alert lead (days), the proof rule, the holds for each payment method (days), when the
 * settlement period starts, and the accounts sellers may be paid from. The hold, start and
 * account keys have no row until they are set.
 */
export const bidFinanceSetting = pgTable("bid_finance_setting", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedBy: text("updated_by"),
});
