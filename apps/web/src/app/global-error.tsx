"use client";

import { useReportRouteError } from "@/lib/observability/use-report-route-error";
import { BID_MARK } from "@auction/branding/bid-mark";
import { readLaxTheme } from "@auction/marketing-ui/theme/lax-theme";
import { GlobalErrorPage } from "@auction/ui/lax/global-error-page";
import { useLayoutEffect, useState } from "react";
import { montserrat, outfit } from "./fonts";

/**
 * Replaces the root layout when it throws, so the shared crash page styles itself inline and this
 * module imports the fonts itself (the layout's `@font-face` rules never reach it). The layout's theme bootstrap does not run
 * either, so the visitor's saved LAX theme is read here, before the first paint; with none saved the
 * page follows the device's setting. In development
 * the page shows the error message instead of the standard sentence.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [scheme, setScheme] = useState<"light" | "dark" | undefined>(undefined);
  useReportRouteError(error);
  useLayoutEffect(() => {
    setScheme(readLaxTheme() ?? undefined);
  }, []);
  return (
    <GlobalErrorPage
      product="bid"
      mark={BID_MARK}
      reset={reset}
      scheme={scheme}
      htmlClassName={`${montserrat.variable} ${outfit.variable}`}
      {...(process.env.NODE_ENV === "development" ? { description: error.message } : {})}
    />
  );
}
