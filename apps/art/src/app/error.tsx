"use client";

import { MARKETING_PAGE_SHELL } from "@auction/branding";
import { cn } from "@auction/ui";
import { RouteErrorState } from "@auction/ui/lax/route-error-state";
import * as Sentry from "@sentry/nextjs";
import Link from "next/link";

function reportArtRouteError(error: Error & { digest?: string }) {
  Sentry.captureException(error);
}

export default function ArtRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className={cn(MARKETING_PAGE_SHELL, "py-10")}>
      <RouteErrorState
        product="art"
        error={error}
        reset={reset}
        report={reportArtRouteError}
        Link={Link}
      />
    </div>
  );
}
