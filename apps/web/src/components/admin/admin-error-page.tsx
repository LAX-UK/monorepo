"use client";

import { reportRouteError } from "@/lib/observability/use-report-route-error";
import { RouteErrorState, type StaffLinkComponent } from "@auction/staff-ui";
import Link from "next/link";

const NextLink: StaffLinkComponent = Link;

type Props = {
  error: Error & { digest?: string };
  reset: () => void;
  /** The nav label of the page that failed: the title reads "Payments could not load". */
  label?: string;
};

/** In development the real message helps; in production the kit's standard sentence reads best. */
function developmentDescription(error: Error): string | undefined {
  return process.env.NODE_ENV === "development" && error.message.trim() ? error.message : undefined;
}

/**
 * A Bid admin route that failed to load: the staff kit's route error, with the nav label as the
 * title, "Back to overview" to /admin, Try again, and the error reported once.
 */
export function AdminErrorPage({ error, reset, label }: Props) {
  const description = developmentDescription(error);
  return (
    <RouteErrorState
      error={error}
      reset={reset}
      backHref="/admin"
      Link={NextLink}
      report={reportRouteError}
      {...(label ? { label } : {})}
      {...(description ? { description } : {})}
    />
  );
}
