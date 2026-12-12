/*
 * Formats are built on first use and never at module load. A module-level `new Intl.NumberFormat`
 * counts as a side effect, so a bundler keeps this whole module (and its formats)
 * for any page that imports anything from the `@auction/ui` barrel, used or not.
 */

/** The true minus sign (U+2212) that leads a negative amount, so it reads the same in every font. */
export const MINUS_SIGN = "−";

export type MoneyOptions = {
  /** ISO 4217 code; pounds when omitted. A malformed code throws a `RangeError`, as `Intl` does. */
  currency?: string;
  /** Whole units (rounded) instead of the currency's usual decimals: "£1,250" not "£1,250.00". */
  whole?: boolean;
};

const moneyFormats: Record<string, Intl.NumberFormat> = {};

/** The en-GB currency format at the currency's own decimals, or at 0 or 2; made once per kind. */
export function moneyFormat(currency: string, digits?: 0 | 2): Intl.NumberFormat {
  const key = `${currency}:${digits}`;
  moneyFormats[key] ??= new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return moneyFormats[key];
}

/** `amount` through `format`, with a true minus sign when it is negative and does not round to zero. */
export function formatSignedMoney(format: Intl.NumberFormat, amount: number): string {
  const text = format.format(Math.abs(amount));
  return amount < 0 && /[1-9]/.test(text) ? `${MINUS_SIGN}${text}` : text;
}

/**
 * An amount in major units (pounds, euros) for display, in en-GB: "£1,250.00". The one money
 * formatter the display helpers delegate to (other currency formatters are not migrated yet). A negative amount leads with a true minus sign
 * ("−£20.00"), never a hyphen, so it does not rely on colour. Zero, and an amount that rounds to
 * zero, carry no sign. Amounts must be finite.
 */
export function formatMajorMoney(amount: number, options?: MoneyOptions): string {
  return formatSignedMoney(
    moneyFormat((options?.currency ?? "GBP").toUpperCase(), options?.whole ? 0 : undefined),
    amount,
  );
}

/**
 * An amount in minor units (pence, cents) for display: "£1,250.00", "−£20.00", "€5.00". Each
 * currency's own decimals set the divisor (yen has none), so nothing is misscaled.
 */
export function formatMoney(minor: number, options?: MoneyOptions): string {
  const code = (options?.currency ?? "GBP").toUpperCase();
  const digits = moneyFormat(code).resolvedOptions().maximumFractionDigits ?? 2;
  return formatMajorMoney(minor / 10 ** digits, { currency: code, whole: !!options?.whole });
}
