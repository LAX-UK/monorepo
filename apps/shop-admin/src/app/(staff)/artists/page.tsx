import { AdminFailedPage } from "@/components/admin-fetch-state";
import { ArtistList } from "@/components/artists/artist-list.client";
import { ListLoading } from "@/components/loading/list-loading";
import { loadArtistListPage } from "@/server/application/load-artwork-pages";
import { artistHref, artistList } from "@/server/domain/artist-list.vm";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export const metadata = { title: "Artists" };

export default function ArtistsPage(props: Parameters<typeof ArtistsBody>[0]) {
  return (
    <Suspense fallback={<ListLoading screen="artists" />}>
      <ArtistsBody {...props} />
    </Suspense>
  );
}

async function ArtistsBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const state = artistList.parse(await searchParams);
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
