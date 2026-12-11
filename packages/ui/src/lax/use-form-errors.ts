"use client";

import { useCallback } from "react";
import { formShowsSummary } from "./form-errors-rule.js";

export type FormErrors = {
  /** True when the form lists its errors in a summary. */
  showSummary: boolean;
  /**
   * What to hand the error summary: the errors of a form with two or more fields, nothing for a
   * one-field form, whose message belongs under its field only.
   */
  summaryOf: <Item>(errors: readonly Item[]) => readonly Item[];
};

const NONE: readonly never[] = [];

/**
 * The one rule for showing a form's errors. A form with one field shows its message under the
 * field only; a form with two or more also lists what to fix in the error summary at the top.
 * Pass the number of fields that can error, and pass the summary `summaryOf(errors)`.
 */
export function useFormErrors({ fieldCount }: { fieldCount: number }): FormErrors {
  const showSummary = formShowsSummary(fieldCount);
  const summaryOf = useCallback(
    <Item>(errors: readonly Item[]): readonly Item[] => (showSummary ? errors : NONE),
    [showSummary],
  );
  return { showSummary, summaryOf };
}
