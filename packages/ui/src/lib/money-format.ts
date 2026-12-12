import { MINUS_SIGN } from "./money-gbp.js";

/*
 * Formats are built on first use and never at module load. A module-level `new Intl.NumberFormat`
 * or `new Map` counts as a side effect, so a bundler keeps this whole module (and its formats)
 * for any page that imports anything from the `@auction/ui` barrel, used or not.
 */

export type MoneyOptions = {
  /** ISO 4217 code; pounds when omitted. A malformed code throws a `RangeError`, as `Intl` does. */
  currency?: string;
  /** Whole units (rounded) instead of the currency's usual decimals: "£1,250" not "£1,250.00". */
  whole?: boolean;
};

let moneyFormats: Map<string, Intl.NumberFormat> | undefined;

/** The en-GB currency format at the currency's own decimals, or at 0 or 2; made once per kind. */
export function moneyFormat(currency: string, digits?: 0 | 2): Intl.NumberFormat {
  moneyFormats ??= new Map();
  const key = `${currency}:${digits}`;
  let format = moneyFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    moneyFormats.set(key, format);
  }
  return format;
}

/**
 * An amount in major units (pounds, euros) for display, in en-GB: "£1,250.00". The one money
 * formatter every product's helper delegates to. A negative amount leads with a true minus sign
 * ("−£20.00"), never a hyphen, so it does not rely on colour. Zero, and an amount that rounds to
 * zero, carry no sign. Amounts must be finite.
 */
export function formatMajorMoney(amount: number, options?: MoneyOptions): string {
  const text = moneyFormat(
    (options?.currency ?? "GBP").toUpperCase(),
    options?.whole ? 0 : undefined,
  ).format(Math.abs(amount));
  return amount < 0 && /[1-9]/.test(text) ? `${MINUS_SIGN}${text}` : text;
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
