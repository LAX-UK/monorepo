import { AdminFailedPage } from "@/components/admin-fetch-state";
import { ArtistRecordPage } from "@/components/artists/artist-record-page.client";
import { RecordLoading } from "@/components/loading/record-loading";
import { RecordTrailProvider } from "@/components/records/record-trail.client";
import { loadArtistPage } from "@/server/application/load-artwork-pages";
import { loadRecordTrail } from "@/server/application/load-record-trail";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

export const metadata = { title: "Artist" };

export default function ArtistDetailPage(props: Parameters<typeof ArtistDetailBody>[0]) {
  return (
    <Suspense fallback={<RecordLoading withMeta metaWraps withActions />}>
      <ArtistDetailBody {...props} />
    </Suspense>
  );
}

async function ArtistDetailBody({
  params,
  searchParams,
}: {
  params: Promise<{ artistId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { artistId } = await params;
  const [result, trail] = await Promise.all([
    loadArtistPage(artistId),
    loadRecordTrail("artist", artistId, searchParams),
  ]);
  if (result.status === "unauthorized") redirect("/login");
  if (result.status === "not_found") notFound();
  if (result.status !== "ok") {
    return <AdminFailedPage title="Artist" status={result.status} />;
  }
  return (
    <RecordTrailProvider trail={trail}>
      <ArtistRecordPage
        detail={result.data.detail}
        canWrite={result.data.permissions.write}
        canLinkSignIn={result.data.permissions.linkSignIn}
      />
    </RecordTrailProvider>
  );
}
