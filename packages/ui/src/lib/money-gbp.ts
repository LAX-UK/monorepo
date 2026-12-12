/**
 * Pounds from whole pence, on its own so a header, a nav or a price label can show an amount
 * without loading the general money helpers (parsing, ranges, other currencies) beside it.
 */

/** The true minus sign (U+2212) that leads a negative amount, so it reads the same in every font. */
export const MINUS_SIGN = "−";

const GBP = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

/** "£1,234.50" from whole pence; a negative amount leads with a true minus sign: "−£20.00". */
export function formatGbp(pence: number): string {
  const text = GBP.format(Math.abs(pence) / 100);
  return pence < 0 ? `${MINUS_SIGN}${text}` : text;
}
