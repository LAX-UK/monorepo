"use client";

import { readNextErrorDigest } from "@auction/observability/next-error-digest";
import { RouteErrorState, type StaffLinkComponent } from "@auction/staff-ui";
import * as Sentry from "@sentry/nextjs";
import Link from "next/link";

const NextLink: StaffLinkComponent = Link;

/** Report the failure once, tagged with the Next.js digest so it matches the server-side event. */
function reportStaffRouteError(error: Error & { digest?: string }): void {
  Sentry.withScope((scope) => {
    const digest = readNextErrorDigest(error);
    if (digest) {
      scope.setTag("next.digest", digest);
      scope.setTag("next.error_source", "client");
    }
    Sentry.captureException(error);
  });
}

export default function StaffError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteErrorState
      error={error}
      reset={reset}
      backHref="/overview"
      Link={NextLink}
      report={reportStaffRouteError}
    />
  );
}
