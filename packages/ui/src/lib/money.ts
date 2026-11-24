/**
 * Pounds on screen, pence in data. Staff type and read pounds ("12.50"); APIs take whole pence.
 * Parsing is strict so a typo never becomes a different amount: at most two decimal places, an
 * optional "£" and thousands commas, nothing else.
 */
export type ParsedPence =
  | { ok: true; pence: number }
  | { ok: false; reason: "empty" | "invalid" | "too_precise" };

const AMOUNT = /^(\d{1,3}(,\d{3})+|\d+)?(\.(\d*))?$/;

export function parsePoundsToPence(input: string): ParsedPence {
  const text = input.trim().replace(/^£\s*/, "");
  if (text === "") return { ok: false, reason: "empty" };
  const match = AMOUNT.exec(text);
  if (!match || (match[1] === undefined && !match[4])) return { ok: false, reason: "invalid" };
  const whole = (match[1] ?? "0").replaceAll(",", "");
  const fraction = match[4] ?? "";
  if (fraction.length > 2) return { ok: false, reason: "too_precise" };
  const pence = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(pence)) return { ok: false, reason: "invalid" };
  return { ok: true, pence };
}

/**
 * Pounds from what a person typed ("£10,000.50" → 10000.5): `null` when empty, `NaN` when it does
 * not read as an amount. The same strict reading as `parsePoundsToPence`, so "5,000" is five
 * thousand pounds and never five.
 */
export function parsePounds(input: string): number | null {
  const parsed = parsePoundsToPence(input);
  if (parsed.ok) return parsed.pence / 100;
  return parsed.reason === "empty" ? null : Number.NaN;
}

const POUNDS = new Intl.NumberFormat("en-GB", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const GBP = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

/** "1,234.50" — the editable text for an amount, without the symbol. */
export function formatPenceAsPounds(pence: number): string {
  return POUNDS.format(pence / 100);
}

/** "£1,234.50" — an amount for display. */
export function formatGbp(pence: number): string {
  return GBP.format(pence / 100);
}

/** The one separator between two amounts: an en dash with a space either side. */
export const MONEY_RANGE_SEPARATOR = " – ";

const currencyFormats = new Map<string, Intl.NumberFormat>();

/** The en-GB format for a currency at 0 or 2 decimals, made once per pair. */
function currencyFormat(currency: string, digits: 0 | 2): Intl.NumberFormat {
  const key = `${currency}:${digits}`;
  let format = currencyFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    currencyFormats.set(key, format);
  }
  return format;
}

const hasPence = (minor: number) => minor % 100 !== 0;

/** Whole units unless the amount has a fraction, which it keeps, so nothing is rounded away. */
function formatWholeMinor(minor: number, currency: string): string {
  return currencyFormat(currency, hasPence(minor) ? 2 : 0).format(minor / 100);
}

/**
 * Two ends in one form: whole units, or both to the penny when either end has pence
 * ("£99.50 – £150.00"), so a range never shows its ends differently. One figure when they agree.
 */
function formatMinorRange(low: number, high: number, currency: string): string {
  const format = currencyFormat(currency, hasPence(low) || hasPence(high) ? 2 : 0);
  if (low === high) return format.format(low / 100);
  return `${format.format(low / 100)}${MONEY_RANGE_SEPARATOR}${format.format(high / 100)}`;
}

/**
 * "£340": an amount in whole pounds, for browsing, filters and estimates, where pence are noise.
 * An amount that is not a whole number of pounds keeps its pence ("£99.50"), so nothing is ever
 * rounded away. The one copy of this rule: Shop's `formatGbpPenceForDisplay` calls it.
 *
 * Takes non-negative integer pence. A fraction of a penny is not money; it falls to the penny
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
