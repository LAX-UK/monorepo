import { AdminFailedPage } from "@/components/admin-fetch-state";
import { ArtworkList } from "@/components/artworks/artwork-list.client";
import { ListLoading } from "@/components/loading/list-loading";
import { loadArtworkListPage } from "@/server/application/load-artwork-pages";
import { artworkRecordHref, parseArtworkListQuery } from "@/server/domain/artwork-list.vm";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export const metadata = { title: "Artworks" };

export default function ShopAdminArtworksPage(props: Parameters<typeof ShopAdminArtworksBody>[0]) {
  return (
    <Suspense fallback={<ListLoading screen="artworks" />}>
      <ShopAdminArtworksBody {...props} />
    </Suspense>
  );
}

async function ShopAdminArtworksBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseArtworkListQuery(await searchParams);
  // A link to the artwork panel that used to be here now opens the artwork's page.
  if (query.artwork) redirect(artworkRecordHref(query, query.artwork));
  const result = await loadArtworkListPage(query);
  if (result.status === "unauthorized") redirect("/login");
  if (result.status !== "ok") return <AdminFailedPage title="Artworks" status={result.status} />;
  const { page, loadFailed, selectedArtistName, permissions } = result.data;

  return (
    <ArtworkList
      query={query}
      page={page}
      loadFailed={loadFailed}
      selectedArtistName={selectedArtistName}
      permissions={permissions}
    />
  );
}
