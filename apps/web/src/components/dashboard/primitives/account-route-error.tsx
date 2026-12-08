"use client";

import DashboardRouteError from "@/components/dashboard/dashboard-route-error";

type AccountRouteErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
  title: string;
  description: string;
};

/**
 * A personal account page that failed to render. The route's `error.tsx` replaces the whole
 * segment, so this is the page-level kit state: the page's own title and reassurance, "Try again"
 * and the way back to the account home. The in-page list failure stays `AccountLoadError`.
 */
export function AccountRouteError({ error, reset, title, description }: AccountRouteErrorProps) {
  return (
    <DashboardRouteError error={error} reset={reset} title={title} description={description} />
  );
}
