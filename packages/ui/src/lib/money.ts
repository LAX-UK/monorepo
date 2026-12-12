import { formatSignedMoney, moneyFormat } from "./money-format.js";
import { formatGbp } from "./money-gbp.js";

export { formatGbp };
export { MINUS_SIGN, formatMajorMoney, formatMoney } from "./money-format.js";
export type { MoneyOptions } from "./money-format.js";
export { parsePounds, parsePoundsToPence } from "./money-parse.js";
export type { ParsedPence } from "./money-parse.js";

let poundsFormat: Intl.NumberFormat | undefined;

/** "1,234.50" — the editable text for an amount, without the symbol. */
export function formatPenceAsPounds(pence: number): string {
  poundsFormat ??= new Intl.NumberFormat("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return poundsFormat.format(pence / 100);
}

/** The one separator between two amounts: an en dash with a space either side. */
export const MONEY_RANGE_SEPARATOR = " – ";

const hasPence = (minor: number) => minor % 100 !== 0;

/** Whole units unless the amount has a fraction, which it keeps, so nothing is rounded away. */
function formatWholeMinor(minor: number, currency: string): string {
  return formatSignedMoney(moneyFormat(currency, hasPence(minor) ? 2 : 0), minor / 100);
}

/**
 * Two ends in one form: whole units, or both to the penny when either end has pence
 * ("£99.50 – £150.00"), so a range never shows its ends differently. One figure when they agree.
 */
function formatMinorRange(low: number, high: number, currency: string): string {
  const format = moneyFormat(currency, hasPence(low) || hasPence(high) ? 2 : 0);
  if (low === high) return formatSignedMoney(format, low / 100);
  return `${formatSignedMoney(format, low / 100)}${MONEY_RANGE_SEPARATOR}${formatSignedMoney(format, high / 100)}`;
}

/**
 * "£340": an amount in whole pounds, for browsing, filters and estimates, where pence are noise.
 * An amount that is not a whole number of pounds keeps its pence ("£99.50"), so nothing is ever
 * rounded away. The one copy of this rule: Shop's `formatGbpPenceForDisplay` calls it.
 *
 * Takes integer pence; a negative amount leads with a true minus sign ("−£12.50"). A fraction of a penny is not money; it falls to the penny
 * format and `Intl` rounds it (1.5 gives "£0.02"), so callers must pass integer pence.
 */
export function formatGbpWhole(pence: number): string {
  return formatWholeMinor(pence, "GBP");
}

/**
 * A price filter or band, from non-negative integer pence: "£500 – £5,000", "From £500",
 * "Up to £5,000", one figure when both ends agree, or null when neither end is set. One wording
 * for every product's price chips and presets (CSW-103).
 *
 * Whole pounds, unless an end has pence: then both ends show them ("£99.50 – £150.00"), so the
 * two ends always read alike and nothing is rounded away.
 */
export function formatPriceRange(range: {
  minPence?: number | null | undefined;
  maxPence?: number | null | undefined;
}): string | null {
  const { minPence, maxPence } = range;
  const hasMin = minPence != null;
  const hasMax = maxPence != null;
  if (hasMin && hasMax) return formatMinorRange(minPence, maxPence, "GBP");
  if (hasMin) return `From ${formatGbpWhole(minPence)}`;
  if (hasMax) return `Up to ${formatGbpWhole(maxPence)}`;
  return null;
}

/**
 * A lot's estimate, from non-negative integer minor units: "£4,000 – £6,000", or one figure when
 * both ends agree, with the spaced en dash everywhere (cards, lot page, lists) (CSW-104). An
 * estimate keeps its own currency when the catalogue gives one ("€4,000 – €6,000").
 *
 * Whole pounds, as CSW-104 asks, for every estimate in whole pounds, which is every real one. It
 * departs from the row's "drops pence" in one case: an estimate with pence shows them on both
 * ends ("£99.50 – £150.00") rather than rounding a figure the auction house set.
 */
export function formatEstimateRange(estimate: {
  lowPence: number;
  highPence: number;
  currency?: string;
}): string {
  return formatMinorRange(estimate.lowPence, estimate.highPence, estimate.currency ?? "GBP");
}
