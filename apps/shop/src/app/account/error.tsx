"use client";

import { ShopCommerceRouteError } from "@/components/shop-commerce-route-error";

export default function AccountError({
  error,
  reset,
}: { error: Error & { digest?: string }; reset: () => void }) {
  return <ShopCommerceRouteError title="Account unavailable" error={error} reset={reset} />;
}
