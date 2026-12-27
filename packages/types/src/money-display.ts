/*
 * The one place server code turns an amount into en-GB currency text ("£1,250.00"). Formats are
 * built on first use and kept, so importing this module has no side effect.
 *
 * It does not change an amount: callers pass the figure they already hold, in pounds
 * (`formatMoneyAmount`) or in pence (`formatMoneyPence`). A negative amount keeps `Intl`'s own
 * hyphen ("-£20.00"); a caller that wants a true minus sign formats the absolute value and adds it.
 */

export type MoneyDisplayOptions = {
  /** ISO 4217 code; pounds when omitted. */
  currency?: string;
  /** Fewest decimals shown; the currency's own when omitted. */
  minimumFractionDigits?: number;
  /** Most decimals shown; the currency's own when omitted ("whole pounds" is `0`). */
  maximumFractionDigits?: number;
};

const formats = new Map<string, Intl.NumberFormat>();

function moneyFormat(options: MoneyDisplayOptions | undefined): Intl.NumberFormat {
  const currency = options?.currency ?? "GBP";
  const key = `${currency}:${options?.minimumFractionDigits ?? ""}:${options?.maximumFractionDigits ?? ""}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      minimumFractionDigits: options?.minimumFractionDigits,
      maximumFractionDigits: options?.maximumFractionDigits,
    });
    formats.set(key, format);
  }
  return format;
}

/** An amount in major units (pounds) as currency text: 1234.5 → "£1,234.50". */
export function formatMoneyAmount(amount: number, options?: MoneyDisplayOptions): string {
  return moneyFormat(options).format(amount);
}

/** An amount in pence as currency text: 123450 → "£1,234.50". */
export function formatMoneyPence(pence: number, options?: MoneyDisplayOptions): string {
  return moneyFormat(options).format(pence / 100);
}
