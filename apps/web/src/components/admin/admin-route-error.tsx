"use client";

import { AdminErrorPage } from "@/components/admin/admin-error-page";

type AdminRouteErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

/** Shared client error boundary for admin route segments. */
export default function AdminRouteError({ error, reset }: AdminRouteErrorProps) {
  return <AdminErrorPage error={error} reset={reset} />;
}
