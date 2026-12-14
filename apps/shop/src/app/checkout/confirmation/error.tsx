"use client";

import { ShopCommerceRouteError } from "@/components/shop-commerce-route-error";

export default function ConfirmationError({
  error,
  reset,
}: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ShopCommerceRouteError
      title="Confirmation unavailable"
      error={error}
      reset={reset}
      backHref="/account/orders"
      backLabel="View orders"
    />
  );
}
