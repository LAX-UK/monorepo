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

const wholeFormats = new Map<string, Intl.NumberFormat>();
const pennyFormats = new Map<string, Intl.NumberFormat>();

function currencyFormat(cache: Map<string, Intl.NumberFormat>, currency: string, digits: number) {
  let format = cache.get(currency);
  if (!format) {
    format = new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    cache.set(currency, format);
  }
  return format;
}

/** Whole units unless the amount has a fraction, which it keeps, so nothing is rounded away. */
function formatWholeMinor(minor: number, currency: string): string {
  const format =
    minor % 100 === 0
      ? currencyFormat(wholeFormats, currency, 0)
      : currencyFormat(pennyFormats, currency, 2);
  return format.format(minor / 100);
}

/**
 * "£340": an amount in whole pounds, for browsing, filters and estimates, where pence are noise.
 * An amount that is not a whole number of pounds keeps its pence ("£99.50"), so nothing is ever
 * rounded away. Takes integer pence.
 */
export function formatGbpWhole(pence: number): string {
  return formatWholeMinor(pence, "GBP");
}

/**
 * A price filter or band, from integer pence: "£500 – £5,000", "From £500", "Up to £5,000", or
 * null when neither end is set. One wording for every product's price chips and presets (CSW-103).
 */
export function formatPriceRange(range: {
  minPence?: number | null | undefined;
  maxPence?: number | null | undefined;
}): string | null {
  const { minPence, maxPence } = range;
  const hasMin = minPence != null;
  const hasMax = maxPence != null;
  if (hasMin && hasMax) {
    return `${formatGbpWhole(minPence)}${MONEY_RANGE_SEPARATOR}${formatGbpWhole(maxPence)}`;
  }
  if (hasMin) return `From ${formatGbpWhole(minPence)}`;
  if (hasMax) return `Up to ${formatGbpWhole(maxPence)}`;
  return null;
}

/**
 * A lot's estimate, from integer minor units: "£4,000 – £6,000", or one figure when both ends
 * agree. Whole pounds and the spaced en dash everywhere (cards, lot page, lists) (CSW-104). An
 * estimate keeps its own currency when the catalogue gives one ("€4,000 – €6,000").
 */
export function formatEstimateRange(estimate: {
  lowPence: number;
  highPence: number;
  currency?: string;
}): string {
  const currency = estimate.currency ?? "GBP";
  const low = formatWholeMinor(estimate.lowPence, currency);
  if (estimate.lowPence === estimate.highPence) return low;
  return `${low}${MONEY_RANGE_SEPARATOR}${formatWholeMinor(estimate.highPence, currency)}`;
}
