import type { Database } from "@auction/db";
import { bidFinanceSetting } from "@auction/db/schema";
import type { PayoutClearingSettings, PayoutPaymentMethod, SettlementStart } from "@auction/domain";
import { inArray } from "drizzle-orm";
import type { IPayoutClearingSettingsReader } from "../interfaces/payout-clearing-settings.reader.js";

/** Where each clearing setting is stored in `bid_finance_setting`. */
export const PAYOUT_CLEARING_SETTING_KEYS = {
  holdDays: {
    stripe: "payout_hold_days_stripe",
    recorded_bank_transfer: "payout_hold_days_recorded_bank_transfer",
    private_sale_bank_reference: "payout_hold_days_private_sale_bank_reference",
  } satisfies Record<PayoutPaymentMethod, string>,
  settlementPeriodBusinessDays: "payout_settlement_period_business_days",
  settlementStart: "payout_settlement_start",
} as const;

const whole = (value: string | undefined): number | null =>
  value !== undefined && /^[0-9]{1,12}$/.test(value) ? Number(value) : null;

const start = (value: string | undefined): SettlementStart | null =>
  value === "payment_date" || value === "cleared_date" ? value : null;

/** Reads the clearing settings; a missing or malformed row is unset, never a default. */
export class DrizzlePayoutClearingSettingsReader implements IPayoutClearingSettingsReader {
  constructor(private readonly db: Database) {}

  async read(): Promise<PayoutClearingSettings> {
    const keys = [
      ...Object.values(PAYOUT_CLEARING_SETTING_KEYS.holdDays),
      PAYOUT_CLEARING_SETTING_KEYS.settlementPeriodBusinessDays,
      PAYOUT_CLEARING_SETTING_KEYS.settlementStart,
    ];
    const rows = await this.db
      .select({ key: bidFinanceSetting.key, value: bidFinanceSetting.value })
      .from(bidFinanceSetting)
      .where(inArray(bidFinanceSetting.key, keys));
    const byKey = new Map(rows.map((row) => [row.key, row.value]));
    const hold = (method: PayoutPaymentMethod) =>
      whole(byKey.get(PAYOUT_CLEARING_SETTING_KEYS.holdDays[method]));
    return {
      holdDays: {
        stripe: hold("stripe"),
        recorded_bank_transfer: hold("recorded_bank_transfer"),
        private_sale_bank_reference: hold("private_sale_bank_reference"),
      },
      settlementPeriodBusinessDays: whole(
        byKey.get(PAYOUT_CLEARING_SETTING_KEYS.settlementPeriodBusinessDays),
      ),
      settlementStart: start(byKey.get(PAYOUT_CLEARING_SETTING_KEYS.settlementStart)),
    };
  }
}
