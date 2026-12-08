"use client";

import { isSessionLookupTransientError } from "@/lib/auth/session-lookup-error";
import { reportRouteError } from "@/lib/observability/use-report-route-error";
import { RouteErrorState } from "@auction/ui/lax/route-error-state";
import Link from "next/link";

export type AppRouteErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
  homeHref?: string;
  homeLabel?: string;
  /** Replaces the standard sentence, for a failure the page can explain. */
  description?: string;
};

/** Shared client error boundary UI (the kit's route error state) with Sentry reporting. */
export function AppRouteError({
  error,
  reset,
  title,
  homeHref,
  homeLabel,
  description: descriptionOverride,
}: AppRouteErrorProps) {
  const sessionUnavailable = isSessionLookupTransientError(error);
  const resolvedTitle = sessionUnavailable ? "We couldn’t confirm your session" : title;
  const description = sessionUnavailable
    ? "Your sign-in is still saved. Try again in a moment."
    : (descriptionOverride ?? (process.env.NODE_ENV === "development" ? error.message : undefined));

  return (
    <RouteErrorState
      product="bid"
      error={error}
      reset={reset}
      report={reportRouteError}
      Link={Link}
      {...(resolvedTitle ? { title: resolvedTitle } : {})}
      {...(description ? { description } : {})}
      {...(homeHref ? { homeHref } : {})}
      {...(homeLabel ? { homeLabel } : {})}
    />
  );
}
