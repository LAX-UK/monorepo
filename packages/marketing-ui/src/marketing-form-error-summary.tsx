"use client";

import { ErrorSummary, type ErrorSummaryItem } from "@auction/ui/lax/error-summary";

export type MarketingFormError = ErrorSummaryItem;

export type MarketingFormErrorSummaryProps = {
  errors: ReadonlyArray<MarketingFormError>;
  title?: string;
  /**
   * Changes once per failed submit (a submit counter, 0 before the first). Focus moves to the
   * summary only when it changes, so errors that clear while the person fixes fields never pull
   * focus away. Keep the summary mounted; it renders nothing without errors.
   */
  focusKey: number;
  className?: string;
};

/**
 * What to fix after a failed submit, at the top of a consumer form. This is the kit's one error
 * summary (`ErrorSummary` in `@auction/ui/lax`), kept under its marketing name for its callers.
 */
export function MarketingFormErrorSummary(props: MarketingFormErrorSummaryProps) {
  return <ErrorSummary {...props} />;
}
