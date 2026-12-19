"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formShowsSummary } from "./form-errors-rule.js";

export type FormErrorsOptions = {
  /** How many fields can error right now. */
  fieldCount: number;
  /**
   * The DOM id of the one field that can error. Give it to let the hook handle a one-field form
   * after a failed submit, where there is no summary to take focus: it focuses this field, and
   * sets `announce` when the field already had focus (so its error is read as a live region).
   * Ignored when two or more fields can error.
   */
  singleFieldId?: string | undefined;
};

export type FormErrors = {
  /** True when the form lists its errors in a summary. */
  showSummary: boolean;
  /**
   * What to hand the error summary: the errors of a form with two or more fields, nothing for a
   * one-field form, whose message belongs under its field only.
   */
  summaryOf: <Item>(errors: readonly Item[]) => readonly Item[];
  /** Failed submits so far: the summary's `focusKey`. Counted by `fail`. */
  failedSubmits: number;
  /** Call once per failed submit, after the errors are set. */
  fail: () => void;
  /**
   * One-field form only: true when the field already had focus at the failed submit, so its error
   * must be a live region (`role="alert"`) to be heard. Otherwise the field's description carries
   * the error when focus moves to it.
   */
  announce: boolean;
};

const NONE: readonly never[] = [];

/**
 * The one rule for showing a form's errors. A form with one field shows its message under the
 * field only; a form with two or more also lists what to fix in the error summary at the top.
 * Pass the number of fields that can error, and pass the summary `summaryOf(errors)`.
 *
 * With `singleFieldId`, a failed submit of a one-field form (`fail()`) focuses that field in place
 * of the hidden summary. A form with two or more fields behaves the same with or without it.
 */
export function useFormErrors({ fieldCount, singleFieldId }: FormErrorsOptions): FormErrors {
  const showSummary = formShowsSummary(fieldCount);
  const [failedSubmits, setFailedSubmits] = useState(0);
  const [announce, setAnnounce] = useState(false);
  const focusedFor = useRef(0);
  const single = !showSummary && Boolean(singleFieldId);

  const fail = useCallback(() => {
    if (single) setAnnounce(document.activeElement?.id === singleFieldId);
    setFailedSubmits((count) => count + 1);
  }, [single, singleFieldId]);

  useEffect(() => {
    if (failedSubmits === focusedFor.current) return;
    focusedFor.current = failedSubmits;
    if (single && singleFieldId) document.getElementById(singleFieldId)?.focus();
  }, [single, singleFieldId, failedSubmits]);

  return {
    showSummary,
    summaryOf: (errors) => (showSummary ? errors : NONE),
    failedSubmits,
    fail,
    announce,
  };
}
