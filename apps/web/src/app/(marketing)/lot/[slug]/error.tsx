"use client";

import { AppRouteError } from "@/components/app/app-route-error";
import { LotPageMessage } from "@/components/lot-page/lot-page-message";

/**
 * The lot could not be loaded: our side, nothing lost. Try again, or go to the current auctions
 * (the route names the lot, not its sale, so there is no sale link to offer).
 */
export default function LotError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <LotPageMessage>
      <AppRouteError
        error={error}
        reset={reset}
        title="We couldn’t load this lot"
        description="This is on our side. Your bids are safe. Try again in a moment."
        homeHref="/sales"
        homeLabel="Current auctions"
      />
    </LotPageMessage>
  );
}
