"use client";

import { ShopRouteErrorState } from "@/components/shop-route-error-state";

type CatalogueRouteErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
  browseHref?: string;
  browseLabel?: string;
};

export function CatalogueRouteError({
  error,
  reset,
  title,
  browseHref,
  browseLabel,
}: CatalogueRouteErrorProps) {
  return (
    <div className="shop-home-shell">
      <main id="main-content" className="shop-home">
        <ShopRouteErrorState
          error={error}
          reset={reset}
          {...(title ? { title } : {})}
          {...(browseHref ? { homeHref: browseHref } : {})}
          {...(browseLabel ? { homeLabel: browseLabel } : {})}
        />
      </main>
    </div>
  );
}
