import { errorCopy } from "@/lib/forms/error-copy";
import { parsePoundsToPence } from "@auction/ui/lib/money";

export const LIMIT_INCREASE_ERRORS = {
  missing: errorCopy.required("the new authorised maximum"),
  invalid: "Enter the new authorised maximum as a number, like 10000",
  tooPrecise: "Enter the new authorised maximum with no more than 2 decimal places",
  notPositive: "Enter an amount above 0",
  notAboveCurrent: (current: string) => `Enter an amount above your current maximum of ${current}`,
} as const;

export type LimitIncreaseResult = { ok: true; pence: number } | { ok: false; error: string };

/**
 * Checks the typed amount in whole pence. `current` is the authorised maximum already in place;
 * its label is shown back when the new amount does not raise it.
 */
export function validateLimitIncrease(
  raw: string,
  current: { pence: number; label: string } | null,
): LimitIncreaseResult {
  const parsed = parsePoundsToPence(raw);
  if (!parsed.ok) {
    const error =
      parsed.reason === "empty"
        ? LIMIT_INCREASE_ERRORS.missing
        : parsed.reason === "too_precise"
          ? LIMIT_INCREASE_ERRORS.tooPrecise
          : LIMIT_INCREASE_ERRORS.invalid;
    return { ok: false, error };
  }
  if (parsed.pence <= 0) return { ok: false, error: LIMIT_INCREASE_ERRORS.notPositive };
  if (current && parsed.pence <= current.pence) {
    return { ok: false, error: LIMIT_INCREASE_ERRORS.notAboveCurrent(current.label) };
  }
  return { ok: true, pence: parsed.pence };
}

/** An API decimal string ("10000.00") in whole pence; null when it is not a plain amount. */
export function decimalToPence(amount: string | null): number | null {
  if (amount == null) return null;
  const parsed = parsePoundsToPence(amount);
  return parsed.ok ? parsed.pence : null;
}
