"use client";

import { ShopCommerceRouteError } from "@/components/shop-commerce-route-error";

export default function CheckoutError({
  error,
  reset,
}: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ShopCommerceRouteError
      title="Checkout unavailable"
      error={error}
      reset={reset}
      backHref="/basket"
      backLabel="Back to basket"
    />
  );
}
