"use client";

import { GlobalErrorPage } from "@auction/ui/lax";
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { montserrat, outfit } from "./fonts";

/**
 * Replaces the root layout when it throws, so the shared crash page styles itself inline and this
 * module imports the fonts itself (the layout's `@font-face` rules never reach it).
 */
export default function ShopGlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <GlobalErrorPage
      product="shop"
      reset={reset}
      htmlClassName={`${montserrat.variable} ${outfit.variable}`}
    />
  );
}
