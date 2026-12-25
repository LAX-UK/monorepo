/** Platform settlement currency; matches the API's payment currency. */
export const EMAIL_DEFAULT_CURRENCY = "GBP";

const ISO_CURRENCY = /^[A-Z]{3}$/;

/**
 * Formats a major-unit decimal string ("1250.00") for display in an email, e.g. "£1,250.00".
 * Returns null when the amount is missing or not a number, so a caller can leave the sentence
 * out instead of printing a raw value or a placeholder.
 */
export function formatMoneyMajor(
  amount: string | null | undefined,
  currency: string | null | undefined = EMAIL_DEFAULT_CURRENCY,
): string | null {
  if (amount === null || amount === undefined || amount.trim() === "") return null;
  const value = Number.parseFloat(amount);
  if (!Number.isFinite(value)) return null;
  const code = currency?.trim().toUpperCase();
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: code && ISO_CURRENCY.test(code) ? code : EMAIL_DEFAULT_CURRENCY,
  }).format(value);
}

/**
 * Like `formatMoneyMajor`, but without pence when the amount is a whole number of pounds, as the
 * lot page prints it: "100000000.00" → "£100,000,000", "99999999.50" → "£99,999,999.50".
 * Returns null when the amount is missing or not a number.
 */
export function formatMoneyMajorWhole(
  amount: string | null | undefined,
  currency: string | null | undefined = EMAIL_DEFAULT_CURRENCY,
): string | null {
  if (amount === null || amount === undefined || amount.trim() === "") return null;
  const value = Number.parseFloat(amount);
  if (!Number.isFinite(value)) return null;
  if (!Number.isInteger(value)) return formatMoneyMajor(amount, currency);
  const code = currency?.trim().toUpperCase();
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: code && ISO_CURRENCY.test(code) ? code : EMAIL_DEFAULT_CURRENCY,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

const GBP = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

/**
 * Formats integer pence for display in an email, to the penny with thousands separators:
 * 125000 → "£1,250.00". The one pence formatter for every email (CSW-106), so a refund or
 * cancellation never reads "£1250.00".
 */
export function formatGbpPence(pence: number): string {
  return GBP.format(pence / 100);
}
