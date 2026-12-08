"use client";

import { AppRouteError } from "@/components/app/app-route-error";
import { LotPageMessage } from "@/components/lot-page/lot-page-message";
import { useParams } from "next/navigation";

/** The lot could not be loaded: our side, nothing lost. Try again, or go back to its sale. */
export default function LotError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { slug } = useParams<{ slug?: string }>();
  const saleHref = slug ? `/sales/${encodeURIComponent(slug)}` : undefined;
  return (
    <LotPageMessage>
      <AppRouteError
        error={error}
        reset={reset}
        title="We couldn’t load this lot"
        description="This is on our side. Your bids are safe. Try again in a moment."
        {...(saleHref ? { homeHref: saleHref, homeLabel: "Back to the sale" } : {})}
      />
    </LotPageMessage>
  );
}
