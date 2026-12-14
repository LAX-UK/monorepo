"use client";

import { AccountFrame } from "@/components/shell/account-frame";
import { RouteErrorState } from "@auction/ui/lax/route-error-state";
import * as Sentry from "@sentry/nextjs";
import Link from "next/link";

function reportAccountRouteError(error: Error & { digest?: string }) {
  Sentry.captureException(error);
}

/** A client boundary cannot read the session or the product URLs, so it shows the bare shell. */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <AccountFrame viewer={null} nav={[]} products={[]} support={null}>
      <RouteErrorState
        product="account"
        error={error}
        reset={reset}
        report={reportAccountRouteError}
        Link={Link}
        homeHref="/account"
        homeLabel="Go to my account"
      />
    </AccountFrame>
  );
}
