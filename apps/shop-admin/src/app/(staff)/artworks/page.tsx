import { AdminFailedPage } from "@/components/admin-fetch-state";
import { ArtworkList } from "@/components/artworks/artwork-list.client";
import { ListBoundary, type SearchParams } from "@/components/loading/list-boundary";
import { loadArtworkListPage } from "@/server/application/load-artwork-pages";
import { ARTWORK_ACCESS_REASON } from "@/server/domain/artwork-access.vm";
import { artworkRecordHref, parseArtworkListQuery } from "@/server/domain/artwork-list.vm";
import { redirect } from "next/navigation";

export const metadata = { title: "Artworks" };

export default async function ShopAdminArtworksPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  return (
    <ListBoundary screen="artworks" searchParams={params}>
      <ShopAdminArtworksPageBody params={params} />
    </ListBoundary>
  );
}

async function ShopAdminArtworksPageBody({ params }: { params: SearchParams }) {
  const query = parseArtworkListQuery(params);
  // A link to the artwork panel that used to be here now opens the artwork's page.
  if (query.artwork) redirect(artworkRecordHref(query, query.artwork));
  const result = await loadArtworkListPage(query);
  if (result.status === "unauthorized") redirect("/login");
  if (result.status !== "ok")
    return (
      <AdminFailedPage
        title="Artworks"
        status={result.status}
        deniedReason={ARTWORK_ACCESS_REASON.view}
      />
    );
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
