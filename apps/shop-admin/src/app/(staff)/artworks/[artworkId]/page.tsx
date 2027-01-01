import { AdminFailedPage } from "@/components/admin-fetch-state";
import { ArtworkEditor } from "@/components/artworks/artwork-editor.client";
import { RecordTrailProvider } from "@/components/records/record-trail.client";
import { fetchAdminJson } from "@/server/application/load-admin-data";
import { loadArtworkEditorPage } from "@/server/application/load-artwork-pages";
import { loadBidAdminUrl } from "@/server/application/load-bid-admin-url";
import { loadRecordTrail } from "@/server/application/load-record-trail";
import { getShopAdminContainer } from "@/server/container";
import { ARTWORK_ACCESS_REASON } from "@/server/domain/artwork-access.vm";
import { zohoProductUrl } from "@/server/domain/zoho-register.vm";
import { LONDON_TIME_ZONE, calendarYear } from "@auction/datetime";
import type { AdminEditionFraming } from "@auction/shop-contracts";
import { notFound, redirect } from "next/navigation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata = { title: "Artwork" };

export default async function ArtworkEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ artworkId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { artworkId } = await params;
  if (!UUID.test(artworkId)) notFound();
  const [result, trail] = await Promise.all([
    loadArtworkEditorPage(artworkId),
    loadRecordTrail("artwork", artworkId, searchParams),
  ]);
  if (result.status === "unauthorized") redirect("/login");
  if (result.status === "not_found") notFound();
  if (result.status !== "ok")
    return (
      <AdminFailedPage
        title="Artwork"
        status={result.status}
        deniedReason={ARTWORK_ACCESS_REASON.view}
      />
    );
  const { detail, permissions } = result.data;
  const { arrived } = await searchParams;
  const zohoLink = detail?.zohoLink ?? null;
  // Framing belongs to prints; an original has none, and a failed read leaves the rest usable.
  const framingRead = detail?.run
    ? await fetchAdminJson<AdminEditionFraming>(`artworks/${detail.artworkId}/framing`)
    : null;
  return (
    <RecordTrailProvider trail={trail}>
      <ArtworkEditor
        key={detail?.artworkId}
        detail={detail}
        permissions={permissions}
        currentYear={calendarYear(new Date(), LONDON_TIME_ZONE)}
        framing={framingRead?.status === "ok" ? framingRead.data : null}
        framingFailed={framingRead !== null && framingRead.status !== "ok"}
        arrivedFromZoho={arrived === "zoho"}
        bidAdminUrl={await loadBidAdminUrl()}
        zohoUrl={
          zohoLink
            ? zohoProductUrl(
                getShopAdminContainer().config.crmRecordUrlTemplate,
                zohoLink.zohoProductId,
              )
            : null
        }
      />
    </RecordTrailProvider>
  );
}
