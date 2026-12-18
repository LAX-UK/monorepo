/** A count in tabular figures, safe to call from server and client components alike. */
const COUNT = new Intl.NumberFormat("en-GB");

/** Smallest unit first; a value that rounds up to 1,000 of one unit moves to the next. */
const COMPACT_UNITS = [
  { size: 1_000, suffix: "k" },
  { size: 1_000_000, suffix: "m" },
  { size: 1_000_000_000, suffix: "bn" },
] as const;

/** Shown for a value that is not a finite number (NaN, Infinity, a missing value). */
const COUNT_FALLBACK = "\u2014";

function isFiniteCount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * A count in full ("1,284"); above 99,999 in compact form ("312k", "1m") so a tab keeps its size.
 * The compact form is built here rather than with Intl's compact notation, whose suffix differs
 * between ICU versions ("128K" on some servers, "128k" in browsers) and broke hydration.
 */
export function formatCount(value: number): string {
  if (!isFiniteCount(value)) return COUNT_FALLBACK;
  if (value <= 99_999) return COUNT.format(value);
  for (const [index, { size, suffix }] of COMPACT_UNITS.entries()) {
    const rounded = Math.round(value / size);
    const isLastUnit = index === COMPACT_UNITS.length - 1;
    if (rounded < 1_000 || isLastUnit) return `${COUNT.format(rounded)}${suffix}`;
  }
  return COUNT.format(value);
}

/**
 * A count always in full ("1,234,567"), for a place with room to spare, such as a detail page or
 * an export, where `formatCount`'s compact form would hide digits. Same en-GB grouping as
 * `formatCount`, so the two agree for ordinary finite values below 100,000.
 *
 * Non-finite and non-number input (NaN, Infinity, -Infinity) returns an em dash, as in `formatCount`,
 * rather than "NaN" or the infinity sign.
 */
export function formatExactCount(value: number): string {
  if (!isFiniteCount(value)) return COUNT_FALLBACK;
  return COUNT.format(value);
}
