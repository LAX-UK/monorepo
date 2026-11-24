"use client";

import { useReportRouteError } from "@/lib/observability/use-report-route-error";
import { GlobalErrorPage } from "@auction/ui/lax/global-error-page";
import { montserrat, outfit } from "./fonts";

/**
 * Replaces the root layout when it throws, so the shared crash page styles itself inline and this
 * module imports the fonts itself (the layout's `@font-face` rules never reach it). In development
 * the page shows the error message instead of the standard sentence.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useReportRouteError(error);
  return (
    <GlobalErrorPage
      product="bid"
      reset={reset}
      htmlClassName={`${montserrat.variable} ${outfit.variable}`}
      {...(process.env.NODE_ENV === "development" ? { description: error.message } : {})}
    />
  );
}
