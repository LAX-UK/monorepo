"use client";

import { ShopRouteErrorState } from "@/components/shop-route-error-state";
import { MarketingDetailShell } from "@auction/marketing-ui";

type ShopCommerceRouteErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
  backHref?: string;
  backLabel?: string;
};

export function ShopCommerceRouteError({
  error,
  reset,
  title,
  backHref,
  backLabel,
}: ShopCommerceRouteErrorProps) {
  return (
    <MarketingDetailShell shellClassName="shop-page shop-page--error">
      <ShopRouteErrorState
        error={error}
        reset={reset}
        {...(title ? { title } : {})}
        {...(backHref ? { homeHref: backHref } : {})}
        {...(backLabel ? { homeLabel: backLabel } : {})}
      />
    </MarketingDetailShell>
  );
}
