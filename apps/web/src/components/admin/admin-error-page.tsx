"use client";

import { adminRouteErrorMessage } from "@/lib/admin/admin-route-error-message";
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

/**
 * A Bid admin route that failed to load: the staff kit's route error, with the nav label as the
 * title, "Back to Home" to /admin, Try again, and the error reported once.
 */
export function AdminErrorPage({ error, reset, label }: Props) {
  return (
    <RouteErrorState
      error={error}
      reset={reset}
      backHref="/admin"
      backLabel="Back to Home"
      Link={NextLink}
      report={reportRouteError}
      {...(label ? { label } : {})}
      description={adminRouteErrorMessage(error)}
    />
  );
}
