import {
  PersonalDashboardScreen,
  type PersonalDashboardSearchParams,
} from "@/components/admin/personal-dashboard/personal-dashboard-screen";
import { worksRedirectFor } from "@/lib/navigation/works-redirect";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

// The masthead date is taken per request, so the page must never be statically cached.
export const dynamic = "force-dynamic";

export const metadata: Metadata = metadataForPrivate(
  "Home",
  "The work waiting on you, your role's numbers and recent activity.",
);

export default async function AdminHomePage({
  searchParams,
}: {
  searchParams: Promise<
    PersonalDashboardSearchParams & Record<string, string | string[] | undefined>
  >;
}) {
  const moved = worksRedirectFor(await searchParams);
  // A server-side 307, so the address bar and the page agree before anything renders.
  if (moved) redirect(moved);

  return (
    <PersonalDashboardScreen searchParams={searchParams} returnTo="/admin" name="Home" greet />
  );
}
