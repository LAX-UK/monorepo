"use client";

import { readLaxTheme } from "@auction/marketing-ui/theme/lax-theme";
import { GlobalErrorPage } from "@auction/ui/lax";
import * as Sentry from "@sentry/nextjs";
import { useEffect, useLayoutEffect, useState } from "react";
import { montserrat, outfit } from "./fonts";

/**
 * Replaces the root layout when it throws, so the shared crash page styles itself inline and this
 * module imports the fonts itself (the layout's `@font-face` rules never reach it). The layout's
 * theme bootstrap does not run either, so the visitor's saved LAX theme is read here, before the
 * first paint; with none saved the page follows the device's setting.
 */
export default function ShopGlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [scheme, setScheme] = useState<"light" | "dark" | undefined>(undefined);
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  useLayoutEffect(() => {
    setScheme(readLaxTheme() ?? undefined);
  }, []);

  return (
    <GlobalErrorPage
      product="shop"
      reset={reset}
      scheme={scheme}
      htmlClassName={`${montserrat.variable} ${outfit.variable}`}
    />
  );
}
