"use client";

import { ShopCommerceRouteError } from "@/components/shop-commerce-route-error";

export default function ShopRootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <ShopCommerceRouteError error={error} reset={reset} />;
}
