"use client";

import { CatalogueRouteError } from "@/components/catalogue-route-error";

export default function ArtistsError({
  error,
  reset,
}: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <CatalogueRouteError title="Artists temporarily unavailable" error={error} reset={reset} />
  );
}
