import { AdminFailedPage } from "@/components/admin-fetch-state";
import { ArtworkEditor } from "@/components/artworks/artwork-editor.client";
import { RecordLoading } from "@/components/loading/record-loading";
import { loadNewArtworkPage } from "@/server/application/load-artwork-pages";
import { singleParam } from "@/server/domain/list-url-state";
import { LONDON_TIME_ZONE, calendarYear } from "@auction/datetime";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export const metadata = { title: "New artwork" };

export default function NewArtworkPage(props: Parameters<typeof NewArtworkBody>[0]) {
  return (
    <Suspense fallback={<RecordLoading withRail={false} />}>
      <NewArtworkBody {...props} />
    </Suspense>
  );
}

async function NewArtworkBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const result = await loadNewArtworkPage(
    singleParam(params.artist),
    singleParam(params.companionOf),
  );
  if (result.status === "unauthorized") redirect("/login");
  if (result.status !== "ok") return <AdminFailedPage title="New artwork" status={result.status} />;
  if (!result.data.permissions.write) {
    return <AdminFailedPage title="New artwork" status="forbidden" />;
  }
  return (
    <ArtworkEditor
      detail={null}
      initialArtist={result.data.initialArtist}
      companionOf={result.data.companionOf}
      permissions={result.data.permissions}
      currentYear={calendarYear(new Date(), LONDON_TIME_ZONE)}
    />
  );
}
