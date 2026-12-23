import { type PayoutClearingSettings, londonDateOfInstant } from "@auction/domain";
import type { IPayoutClearingSettingsReader } from "@auction/persistence/interfaces";

/**
 * Clearing settings under which a sale joins the day it is paid: no hold for any way of paying, the
 * settlement period the seller terms promise, counted from the payment date. For tests that are
 * about something other than clearing; the real settings are read from the finance settings.
 */
export function alwaysClearedSettings(
  over: Partial<PayoutClearingSettings> = {},
): IPayoutClearingSettingsReader {
  const settings: PayoutClearingSettings = {
    holdDays: { stripe: 0, recorded_bank_transfer: 0, private_sale_bank_reference: 0 },
    settlementPeriodBusinessDays: 10,
    settlementStart: "payment_date",
    ...over,
  };
  return { read: async () => settings };
}

/** The settings `alwaysClearedSettings` reads, as a value. */
export const ALWAYS_CLEARED: PayoutClearingSettings = {
  holdDays: { stripe: 0, recorded_bank_transfer: 0, private_sale_bank_reference: 0 },
  settlementPeriodBusinessDays: 10,
  settlementStart: "payment_date",
};

/**
 * A run as the settlement transaction hands it to the core, for a seller with no open payout and
 * every sale cleared: the settlement's own input with the clearing facts it adds.
 */
export function resolvedRun<T extends { periodEnd: Date }>(
  base: T,
  over: Partial<{ clearing: PayoutClearingSettings; today: string }> = {},
) {
  return {
    ...base,
    clearing: over.clearing ?? ALWAYS_CLEARED,
    today: over.today ?? londonDateOfInstant(base.periodEnd),
    open: { state: "none" as const },
  };
}
