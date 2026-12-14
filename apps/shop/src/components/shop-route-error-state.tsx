"use client";

import { RouteErrorState } from "@auction/ui/lax/route-error-state";
import * as Sentry from "@sentry/nextjs";
import Link from "next/link";

type ShopRouteErrorStateProps = {
  error: Error & { digest?: string };
  reset: () => void;
  /** Names the failure when the page can ("Basket unavailable"); the shared title otherwise. */
  title?: string;
  /** Where the way out goes; the Shop home page when left out. */
  homeHref?: string;
  homeLabel?: string;
};

function reportShopRouteError(error: Error & { digest?: string }) {
  Sentry.captureException(error);
}

/**
 * A Shop route error boundary's state: the shared kit state as the page's h1, with the error
 * reported to Sentry once. Its modules ship in the shared `lax-empty-state` chunk
 * (next.config.ts), so the boundaries do not each carry a copy.
 */
export function ShopRouteErrorState({
  error,
  reset,
  title,
  homeHref,
  homeLabel,
}: ShopRouteErrorStateProps) {
  return (
    <RouteErrorState
      product="shop"
      error={error}
      reset={reset}
      report={reportShopRouteError}
      Link={Link}
      {...(title ? { title } : {})}
      {...(homeHref ? { homeHref } : {})}
      {...(homeLabel ? { homeLabel } : {})}
    />
  );
}
