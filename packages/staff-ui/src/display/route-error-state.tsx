"use client";

import type * as React from "react";
import { useEffect, useRef } from "react";
import { StaffButtonLink } from "../primitives/button-link.js";
import { StaffButton } from "../primitives/button.js";
import { loadFailedTitle } from "./load-failed.js";
import { ErrorState } from "./states.js";

export const ROUTE_ERROR_COPY = {
  description: "Something went wrong loading this page. Try again, or go back to the overview.",
  retry: "Try again",
  back: "Back to overview",
} as const;

export type RouteErrorStateProps = {
  /** What the route's `error.tsx` was given. */
  error: Error & { digest?: string };
  /** The route's `reset`; "Try again" re-renders the segment. */
  reset: () => void;
  /** The nav label of the page that failed ("Payments"); the title becomes "Payments could not load". */
  label?: string;
  /**
   * Sends the error to the app's error reporting, once per error. An inline function is fine: a
   * new callback on a re-render does not report the same error again.
   */
  report?: (error: Error & { digest?: string }) => void;
  /** The staff tool's overview: "/admin" in Bid admin, "/overview" in LAX Admin. */
  backHref: string;
  /** The app's link component (e.g. `next/link`); a plain anchor when left out. */
  Link?: React.ElementType;
  /**
   * Replaces the standard sentence, e.g. the error message in development. It wraps anywhere, so a
   * long unbroken token (a stack trace path) cannot push a phone screen sideways.
   */
  description?: React.ReactNode;
  /** h1 by default: the state stands in for the page, header and all. */
  headingLevel?: "h1" | "h2" | "h3";
  className?: string;
};

/**
 * A staff route that failed to render, in one wording for both tools: the nav label as the title
 * ("Payments could not load"), one sentence, "Back to overview", then "Try again" as the primary
 * action, last. The error is reported through `report` so no route forgets to.
 */
export function RouteErrorState({
  error,
  reset,
  label,
  report,
  backHref,
  Link,
  description = ROUTE_ERROR_COPY.description,
  headingLevel = "h1",
  className,
}: RouteErrorStateProps) {
  // The latest callback, read when the error changes, so a caller's inline arrow does not
  // re-run the report on every render. The last error reported is kept too, so each error is
  // reported once, even when an effect runs twice (React's development double run).
  const reportRef = useRef(report);
  const reportedRef = useRef<Error | null>(null);
  useEffect(() => {
    reportRef.current = report;
  });
  useEffect(() => {
    if (reportedRef.current === error) return;
    reportedRef.current = error;
    reportRef.current?.(error);
  }, [error]);

  return (
    <ErrorState
      title={loadFailedTitle(label)}
      description={<span className="[overflow-wrap:anywhere]">{description}</span>}
      headingLevel={headingLevel}
      {...(className ? { className } : {})}
      action={
        <>
          <StaffButtonLink href={backHref} variant="secondary" {...(Link ? { Link } : {})}>
            {ROUTE_ERROR_COPY.back}
          </StaffButtonLink>
          <StaffButton variant="primary" onClick={() => reset()}>
            {ROUTE_ERROR_COPY.retry}
          </StaffButton>
        </>
      }
    />
  );
}
