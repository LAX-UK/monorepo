import { formatMoney } from "@auction/ui/lib/money-format";
import { toDecimalAmount } from "@auction/ui/lib/money-parse";

/**
 * Formats integer minor units (pence, cents) in their own currency, with a true minus sign for a
 * negative amount. The currency is never converted, and an unrecognised code is shown beside the
 * plain figure rather than hidden.
 */
export function formatMinorUnits(amount: number, currency: string): string {
  try {
    return formatMoney(amount, { currency });
  } catch {
    return `${toDecimalAmount(amount)} ${currency}`;
  }
}

/** Joins per-currency amounts side by side, for example "£12,400.00 · €3,100.00". */
export function formatCurrencyTotals(
  totals: readonly { currency: string; amount: number }[],
): string {
  return totals.map((total) => formatMinorUnits(total.amount, total.currency)).join(" · ");
}
