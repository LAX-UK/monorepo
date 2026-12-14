/**
 * The one rule for when a form lists its errors in a summary. Kept as its own module with no
 * imports, so a page that only needs the rule (a one-field form) loads nothing else.
 */

/** A form needs a summary of what to fix only when two or more fields can error. */
export const SUMMARY_MIN_FIELDS = 2;

/** Whether a form with this many fields that can error lists its errors in a summary. */
export function formShowsSummary(fieldCount: number): boolean {
  return fieldCount >= SUMMARY_MIN_FIELDS;
}
