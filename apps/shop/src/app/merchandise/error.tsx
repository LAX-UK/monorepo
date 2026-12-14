"use client";

import { CatalogueRouteError } from "@/components/catalogue-route-error";

/** Merchandise failed to load: the catalogue's error state, with Try again and a way on. */
export default function MerchandiseError({
  error,
  reset,
}: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <CatalogueRouteError
      title="Merchandise isn’t available right now"
      error={error}
      reset={reset}
    />
  );
}
