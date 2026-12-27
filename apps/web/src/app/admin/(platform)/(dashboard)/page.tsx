import { HOME_DESCRIPTION, HomeScreen } from "@/components/admin/home/home-screen";
import type { HomeSearchParams } from "@/lib/admin/home/home-url-state";
import { worksRedirectFor } from "@/lib/navigation/works-redirect";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { refreshHomeBlock } from "./actions";

// The masthead date and every figure are taken per request, so the page is never cached.
export const dynamic = "force-dynamic";

export const metadata: Metadata = metadataForPrivate("Home", HOME_DESCRIPTION);

export default async function AdminHomePage({
  searchParams,
}: {
  searchParams: Promise<HomeSearchParams>;
}) {
  const query = await searchParams;
  const moved = worksRedirectFor(query);
  // A server-side 307, so the address bar and the page agree before anything renders.
  if (moved) redirect(moved);

  return <HomeScreen searchParams={query} refresh={refreshHomeBlock} />;
}
