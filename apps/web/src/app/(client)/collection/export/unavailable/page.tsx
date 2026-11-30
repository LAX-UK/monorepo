import { DashboardPage } from "@/components/dashboard/dashboard-page";
import { AccountLoadError } from "@/components/dashboard/primitives/account-load-error";
import { SetMobileShellTitle } from "@/components/layout/set-mobile-shell-title";
import { requireAuthenticatedUser } from "@/lib/auth/guards.server";
import { collectionExportHref, searchFromPageParams } from "@/lib/seller/collection-export-links";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Export unavailable" };

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Where a Collection export that failed lands, inside the workspace with its header and
 * navigation. The works are untouched; "Try again" asks for the same file once more.
 */
export default async function CollectionExportUnavailablePage({ searchParams }: PageProps) {
  const retryHref = collectionExportHref(searchFromPageParams(await searchParams));
  await requireAuthenticatedUser({ shell: "client", loginNext: retryHref });
  return (
    <DashboardPage>
      <SetMobileShellTitle title="Collection" />
      <AccountLoadError
        title="We couldn't prepare this export"
        description="This is on our side. Your works are not affected. Try again in a moment."
        retryHref={retryHref}
        headingLevel="h1"
      />
    </DashboardPage>
  );
}
