import {
  PersonalDashboardScreen,
  type PersonalDashboardSearchParams,
} from "@/components/admin/personal-dashboard/personal-dashboard-screen";
import { WORKS_DESCRIPTION } from "@/lib/admin/works-copy";
import { ADMIN_WORKS_PATH } from "@/lib/navigation/admin-path";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";

// The masthead date is taken per request, so the page must never be statically cached.
export const dynamic = "force-dynamic";

export const metadata: Metadata = metadataForPrivate("Works", WORKS_DESCRIPTION);

export default function AdminWorksPage({
  searchParams,
}: {
  searchParams: Promise<PersonalDashboardSearchParams>;
}) {
  return (
    <PersonalDashboardScreen
      searchParams={searchParams}
      returnTo={ADMIN_WORKS_PATH}
      name="Works"
      description={WORKS_DESCRIPTION}
    />
  );
}
