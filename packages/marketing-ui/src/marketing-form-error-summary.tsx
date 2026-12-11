"use client";

import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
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
 * summary (`ErrorSummary` in `@auction/ui/lax`), kept under its marketing name for its callers. Consumer
 * pages are not inside a client-density shell, so it sets the client density for itself.
 */
export function MarketingFormErrorSummary(props: MarketingFormErrorSummaryProps) {
  if (props.errors.length === 0) return null;
  return (
    <div className="contents" {...laxDensityAttributes("client")}>
      <ErrorSummary {...props} />
    </div>
  );
}
