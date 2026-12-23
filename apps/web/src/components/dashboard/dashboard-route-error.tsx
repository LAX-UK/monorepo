"use client";

import { AppRouteError } from "@/components/app/app-route-error";
import { AccountsUnavailable } from "@/components/layout/account-switcher/accounts-unavailable";
import { useAccountHomeLink } from "@/components/layout/account-switcher/use-account-home-link";
import { isAccountsUnavailableError } from "@/lib/legal-entity/accounts-unavailable-error";

type DashboardRouteErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
  /** Replaces the standard sentence, for a failure the page can explain. */
  description?: string;
};

/**
 * Shared client error boundary for dashboard route segments, with the way back to the first page
 * of the account in use (Home inside an organisation). A page that could not read the
 * person's accounts gets the accounts retry state; the shell around it stays as it was.
 */
export default function DashboardRouteError({
  error,
  reset,
  title,
  description,
}: DashboardRouteErrorProps) {
  const home = useAccountHomeLink();
  if (isAccountsUnavailableError(error)) {
    return <AccountsUnavailable retry={{ kind: "refresh", reset }} />;
  }
  return (
    <AppRouteError
      error={error}
      reset={reset}
      {...(title ? { title } : {})}
      {...(description ? { description } : {})}
      homeHref={home.href}
      homeLabel={home.label}
    />
  );
}
