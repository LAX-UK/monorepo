"use client";

import { AdminErrorPage } from "@/components/admin/admin-error-page";

type AdminRouteErrorConfig = {
  /** The nav label of the page: the title reads "<label> could not load". */
  label?: string;
};

/**
 * Factory for admin route error boundaries. Every list, queue and finance factory builds on this,
 * so all of Bid admin fails in one wording.
 */
export function createAdminRouteError(config: AdminRouteErrorConfig = {}) {
  return function AdminRouteErrorBoundary({
    error,
    reset,
  }: {
    error: Error & { digest?: string };
    reset: () => void;
  }) {
    return (
      <AdminErrorPage
        error={error}
        reset={reset}
        {...(config.label ? { label: config.label } : {})}
      />
    );
  };
}

/** Factory for admin segment error boundaries (platform hub, impersonation). */
export const createAdminSegmentRouteError = createAdminRouteError;
