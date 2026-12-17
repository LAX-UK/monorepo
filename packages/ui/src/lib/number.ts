/**
 * Plain numbers as text, for ratios, zoom levels and basis points: no grouping, no symbol, a fixed
 * number of decimals, so the same value always reads the same. Money has its own helpers
 * (`formatMoney`, `toDecimalAmount`); counts have `formatCount`.
 */

/** Shown for a value that is not a finite number, as `formatCount` does. */
const NOT_A_NUMBER = "\u2014";

function clampDigits(digits: number): number {
  return Math.min(Math.max(Math.trunc(digits), 0), 20);
}

/**
 * "1.50": `value` to exactly `digits` decimals (0 to 20), no grouping, hyphen for a negative.
 * A value that rounds to zero carries no sign ("-0.001" at 2 digits gives "0.00"). NaN, Infinity
 * and non-numbers give an em dash ("—").
 */
export function formatDecimal(value: number, digits = 2): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return NOT_A_NUMBER;
  const text = value.toFixed(clampDigits(digits));
  return /[1-9]/.test(text) ? text : text.replace("-", "");
}

/**
 * "26%": a ratio (0.256) as a percentage with `digits` decimals (default none). 1 is "100%", and
 * values past 1 or below 0 are not clamped. Same rounding, sign and em dash rules as `formatDecimal`.
 */
export function formatPercent(ratio: number, digits = 0): string {
  const text = formatDecimal(ratio * 100, digits);
  return text === NOT_A_NUMBER ? text : `${text}%`;
}
