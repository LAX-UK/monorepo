/**
 * Pounds on screen, pence in data. Staff type and read pounds ("12.50"); APIs take whole pence.
 * Parsing is strict so a typo never becomes a different amount: at most two decimal places, an
 * optional "£" and thousands commas, nothing else.
 */
import { moneyFormat } from "./money-format.js";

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

let poundsFormat: Intl.NumberFormat | undefined;

/** "1,234.50" — the editable text for an amount, without the symbol. */
export function formatPenceAsPounds(pence: number): string {
  poundsFormat ??= new Intl.NumberFormat("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return poundsFormat.format(pence / 100);
}

/**
 * "1234.50": integer minor units as a plain decimal string for machines: form values, JSON-LD,
 * CSV and API bodies. No grouping, no symbol, a hyphen for a negative amount ("-20.00"), and the
 * currency's own decimals ("1234" for yen, "1234.500" for dinar). Pounds when no currency is given.
 * Throws a `RangeError` for anything that is not a safe integer, so a fraction of a penny is never
 * written out as money.
 */
export function toDecimalAmount(minor: number, currency = "GBP"): string {
  if (!Number.isSafeInteger(minor)) {
    throw new RangeError(`toDecimalAmount needs a safe integer of minor units, got ${minor}`);
  }
  const digits = moneyFormat(currency.toUpperCase()).resolvedOptions().maximumFractionDigits ?? 2;
  const abs = Math.abs(minor);
  const scale = 10 ** digits;
  const whole = Math.trunc(abs / scale);
  const sign = minor < 0 ? "-" : "";
  if (digits === 0) return `${sign}${whole}`;
  return `${sign}${whole}.${String(abs % scale).padStart(digits, "0")}`;
}
