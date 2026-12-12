/**
 * Pounds from whole pence, on its own so a header, a nav or a price label can show an amount
 * without loading the general money helpers (parsing, ranges) beside it. It delegates to the one
 * formatter, whose formats are built lazily and cached.
 */
import { formatMajorMoney } from "./money-format.js";

/** "£1,234.50" from whole pence; a negative amount leads with a true minus sign: "−£20.00". */
export function formatGbp(pence: number): string {
  return formatMajorMoney(pence / 100);
}
