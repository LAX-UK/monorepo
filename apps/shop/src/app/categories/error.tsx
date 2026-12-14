"use client";

import { CatalogueRouteError } from "@/components/catalogue-route-error";

export default function CategoriesError({
  error,
  reset,
}: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <CatalogueRouteError title="Categories temporarily unavailable" error={error} reset={reset} />
  );
}
