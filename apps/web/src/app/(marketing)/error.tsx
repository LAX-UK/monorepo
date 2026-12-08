"use client";

import { AppRouteError } from "@/components/app/app-route-error";

export default function MarketingError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-[calc(100dvh-var(--header-height))] pt-[var(--header-height)]">
      <AppRouteError error={error} reset={reset} />
    </div>
  );
}
