"use client";

import { CatalogueRouteError } from "@/components/catalogue-route-error";

export default function ArtworksError({
  error,
  reset,
}: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <CatalogueRouteError
      title="Editions are unavailable right now"
      error={error}
      reset={reset}
      browseHref="/help"
      browseLabel="Help and contact"
    />
  );
}
