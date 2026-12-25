import { AdminFailedPage } from "@/components/admin-fetch-state";
import { ArtistList } from "@/components/artists/artist-list.client";
import { ListBoundary, type SearchParams } from "@/components/loading/list-boundary";
import { loadArtistListPage } from "@/server/application/load-artwork-pages";
import { artistHref, artistList } from "@/server/domain/artist-list.vm";
import { redirect } from "next/navigation";

export const metadata = { title: "Artists" };

export default async function ArtistsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  return (
    <ListBoundary screen="artists" searchParams={params}>
      <ArtistsPageBody params={params} />
    </ListBoundary>
  );
}

async function ArtistsPageBody({ params }: { params: SearchParams }) {
  const state = artistList.parse(params);
  // A link to the artist panel that used to be here now opens the artist's page.
  if (state.open)
    redirect(artistList.recordHref(state, artistHref(encodeURIComponent(state.open))));
  const result = await loadArtistListPage(state);
  if (result.status === "unauthorized") redirect("/login");
  if (result.status !== "ok") return <AdminFailedPage title="Artists" status={result.status} />;
  return (
    <ArtistList
      state={state}
      page={result.data.page}
      loadFailed={result.data.loadFailed}
      canWrite={result.data.permissions.write}
    />
  );
}
