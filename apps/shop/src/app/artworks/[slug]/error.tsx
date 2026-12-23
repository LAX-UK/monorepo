"use client";

import { CatalogueRouteError } from "@/components/catalogue-route-error";

export default function ArtworkDetailError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <CatalogueRouteError
      error={error}
      reset={reset}
      title="Artwork unavailable"
      browseHref="/artworks"
      browseLabel="Browse artworks"
    />
  );
}
