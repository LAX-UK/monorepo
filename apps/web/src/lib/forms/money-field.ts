import type { ParsedPence } from "@auction/ui/lib/money";
import { z } from "zod";

/**
 * What a form holds for a lax `MoneyInput` (CSW-12): whole pence; `null` when the field is empty;
 * `NaN` when the text does not read as an amount, so the schema can say so instead of treating
 * the field as empty.
 */
export function moneyFieldValue(parsed: ParsedPence): number | null {
  if (parsed.ok) return parsed.pence;
  return parsed.reason === "empty" ? null : Number.NaN;
}

export type MoneyFieldCopy = {
  /** Text that is not an amount, or has more than 2 decimal places. */
  invalid: string;
  /** An amount of £0. */
  notPositive: string;
};

/** An optional amount in whole pence: empty is fine, anything typed must be above £0. */
export function optionalMoneyField(copy: MoneyFieldCopy) {
  return z
    .number({ invalid_type_error: copy.invalid })
    .int(copy.invalid)
    .positive(copy.notPositive)
    .nullable();
}

/**
 * A required amount in whole pence. The type stays `number | null`, the same as the field holds
 * while it is being filled in, so one type serves the form and the checked values.
 */
export function requiredMoneyField(copy: MoneyFieldCopy & { missing: string }) {
  const present = (pence: number | null): boolean => pence !== null;
  return optionalMoneyField(copy).refine(present, copy.missing);
}

/** The pounds an API takes for whole pence. Pence stay whole until this last step. */
export function penceToPounds(pence: number): number {
  return pence / 100;
}
