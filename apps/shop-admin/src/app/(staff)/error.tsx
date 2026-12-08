"use client";

import { RouteErrorState, type StaffLinkComponent } from "@auction/staff-ui";
import * as Sentry from "@sentry/nextjs";
import Link from "next/link";

const NextLink: StaffLinkComponent = Link;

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
      report={Sentry.captureException}
    />
  );
}
