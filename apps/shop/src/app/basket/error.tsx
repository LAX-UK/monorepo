"use client";

import { ShopCommerceRouteError } from "@/components/shop-commerce-route-error";

export default function BasketError({
  error,
  reset,
}: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ShopCommerceRouteError
      title="Basket unavailable"
      error={error}
      reset={reset}
      backHref="/artworks"
      backLabel="Browse artworks"
    />
  );
}
