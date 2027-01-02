import { ViewItemTracker } from "@/components/analytics/view-item-tracker";
import { SetMarketingHeaderTitle } from "@/components/layout/set-marketing-header-title";
import {
  LotActingEntityReconcilerIsland,
  LotBidEntryIsland,
  LotBidHistoryProviderIsland,
  LotConditionReportCtaIsland,
  LotInRoomEntryIsland,
  LotMoreFromRailIsland,
  LotOtherWaysToBidIsland,
  LotPageRestoreGate,
  LotPortsProviderIsland,
} from "@/components/lot-page/lot-page-viewer-islands";
import { LotSaleUnavailable } from "@/components/lot-page/lot-sale-unavailable";
import { LotTemplate } from "@/components/lot-page/lot-template";
import { LotWayfinding } from "@/components/lot-page/lot-wayfinding";
import { WithdrawnLotPage } from "@/components/lot-page/withdrawn-lot-page";
import { AtgExternalBiddingPanel } from "@/components/marketing/atg-external-bidding";
import { LotPager } from "@/components/marketing/lot-pager";
import { MarketingDetailShell } from "@/components/marketing/marketing-detail-shell";
import { MarketingDetailWayfinding } from "@/components/marketing/marketing-detail-wayfinding";
import { RecentlyViewedTracker } from "@/components/marketing/recently-viewed-tracker";
import { NOT_FOUND_COPY } from "@/components/not-found/not-found-copy";
import { OnlineVideoStreamPanel } from "@/components/sections/artwork/online/online-video-stream-panel";
import { withRailServerNodes } from "@/components/sections/artwork/redesign/rail-server-nodes";
import { SaleroomLiveLotBanner } from "@/components/sections/saleroom/saleroom-live-lot-banner";
import { isStrictBidEligibilityEnabled } from "@/lib/bid/strict-bid-eligibility-rollout.server";
import { atgResultWatchable } from "@/lib/catalog/atg-lot-result";
import { atgPhaseMarker } from "@/lib/catalog/atg-public-copy";
import { LiveConnectivityNoticeProvider } from "@/lib/connection/live-connectivity-notice";
import { RealtimeHealthProvider } from "@/lib/connection/realtime-health-provider";
import { LotRealtimeProvider } from "@/lib/context/lot-realtime-provider";
import { OnlineLotLifecycleProvider } from "@/lib/context/online-lot-lifecycle";
import { MaybeSaleroomLiveProvider } from "@/lib/context/saleroom-live-provider";
import { getLotMediaTreatments } from "@/lib/departments/lot-media-treatments.server";
import { isEnglishOnlyAuctionsLocked } from "@/lib/feature-flags/english-only-auctions";
import { contextualIdentityOnboardingHref } from "@/lib/kyc/identity-onboarding";
import { withoutLiveBidState } from "@/lib/lot-page/catalogue-lot";
import {
  getServerWithdrawnLot,
  loadWithdrawnLotPage,
} from "@/lib/lot-page/load-withdrawn-lot.server";
import { chooseLotPageLayout, lotHasRoom } from "@/lib/lot-page/lot-page-route";
import { lotPageViewerFrom } from "@/lib/lot-page/lot-page-viewer";
import { LotPageViewerProvider } from "@/lib/lot-page/lot-page-viewer-context";
import { toLotTemplateData } from "@/lib/lot-page/lot-template-props";
import { loadPublicLotTemplateReads } from "@/lib/lot-page/public-lot-page-reads.server";
import { SALE_STREAM_ANCHOR, saleStreamHref } from "@/lib/lot-page/room-strip";
import { loadLotDetailMetadata, loadLotDetailPage } from "@/lib/marketing/load-lot-detail-page";
import { isRecordId } from "@/lib/routing/record-id";
import { metadataForLot, metadataForNotFound } from "@/lib/seo/metadata-factory";
import { lotPath, salePath } from "@/lib/seo/url";
import { DEFAULT_LOT_MEDIA_TREATMENT, lotMediaTreatment } from "@auction/domain";
import type { Lot, PublicLotView } from "@auction/types";
import type { Metadata } from "next";

type PageProps = {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  if (!isRecordId(id)) return metadataForNotFound(NOT_FOUND_COPY.lot.documentTitle);
  const auction = await loadLotDetailMetadata(id);
  if (!auction) {
    const withdrawn = await getServerWithdrawnLot(id);
    return withdrawn
      ? metadataForNotFound(`${withdrawn.title} (withdrawn)`)
      : metadataForNotFound("Lot not found");
  }
  return metadataForLot(auction);
}

/** The lifecycle provider's lot, from the catalogue lot: its bid fields are neutral placeholders. */
function catalogueLifecycleLot(lot: Lot | PublicLotView) {
  return {
    id: lot.id,
    status: lot.status,
    startTime: lot.startTime,
    endTime: lot.endTime,
    winnerId: lot.winnerId,
    currentPrice: lot.currentPrice,
    ...(lot.hasWinner !== undefined ? { hasWinner: lot.hasWinner } : {}),
    ...(lot.resultPending ? { resultPending: true } : {}),
  };
}

export default async function ArtworkPage({ params, searchParams }: PageProps) {
  const { id, slug } = await params;
  const sp = await searchParams;
  const withdrawn = await loadWithdrawnLotPage({ id, slug, searchParams: sp });
  if (withdrawn) {
    return (
      <MarketingDetailShell useCatalogPt={false} className="pt-[calc(var(--header-height)+8px)]">
        <SetMarketingHeaderTitle title={withdrawn.lot.title} />
        <WithdrawnLotPage data={withdrawn} now={new Date()} />
      </MarketingDetailShell>
    );
  }
  const vm = await loadLotDetailPage({
    id,
    slug,
    searchParams: sp,
    serverNow: Date.now(),
  });
  const {
    serverNow,
    auction,
    saleBundle,
    initialSaleroomStatus,
    parentSale,
    catalogBackHref,
    catalogBackLabel,
    lotNavVM,
    shareUrl,
    rail,
    jsonLdText,
    isOnsiteSale,
    isHybridSale,
    lotStreamCtx,
    conditionReport,
    saleroomLotRefs,
    saleLifecyclePick,
    showPreviewRibbon,
    breadcrumbItems,
    artist,
    lotDocuments,
    viewItemCurrency,
    viewItemPriceMinor,
  } = vm;
  // What the page is drawn with for everyone; `/api/lots/:id/me` replaces it in the browser.
  const signedOutViewer = lotPageViewerFrom(vm);
  // The page is built from cached reads, so the lot it hands the browser carries no bid state
  // (CO-7): price, status, close and result come from the live read and the socket.
  const catalogueAuction = withoutLiveBidState(auction);

  const atgLotState = vm.atgLot;
  const atgReadOnlyCatalog = atgLotState !== null;
  const atgLotMarker = atgLotState ? atgPhaseMarker(atgLotState.phase) : null;

  // Every sale, in-room-only ones included, draws the lot template. Only a lot whose sale could
  // not be loaded has nothing to draw it from.
  const layout = chooseLotPageLayout({
    atgReadOnlyCatalog,
    saleId: auction.saleId,
    saleLoaded: Boolean(saleBundle),
  });
  const onsiteUnavailable = layout === "sale_unavailable";
  const usesLotTemplate = layout === "template";

  const templateReads = usesLotTemplate ? await loadPublicLotTemplateReads(auction.id) : null;
  const mediaTreatment = usesLotTemplate
    ? lotMediaTreatment(auction, await getLotMediaTreatments())
    : DEFAULT_LOT_MEDIA_TREATMENT;

  // The room's live feed and stream are wired for every sale that has a room: hybrid and in-room.
  const hasRoom = lotHasRoom({ atgReadOnlyCatalog, isHybridSale, isOnsiteSale });
  const watchStream = Boolean(lotStreamCtx?.showOnLotPage && saleBundle?.sale?.streamUrl);
  const room = hasRoom
    ? {
        lots: saleroomLotRefs,
        watchHref: saleStreamHref(watchStream),
        orderOfSaleHref: parentSale ? salePath(parentSale) : null,
      }
    : null;

  const bidEntry = (
    <LotBidEntryIsland
      auction={catalogueAuction}
      artistName={artist?.name ?? null}
      buyersPremium={templateReads?.buyersPremium ?? null}
      gate={{
        loginNextPath: lotPath(auction),
        strictBidEligibilityEnabled: isStrictBidEligibilityEnabled(),
        saleRegistrationPath: parentSale ? salePath(parentSale) : null,
        unsupportedAuctionMode:
          isEnglishOnlyAuctionsLocked() &&
          auction.auctionType !== "english" &&
          auction.auctionType !== "buy_it_now",
      }}
    />
  );

  const inRoomEntry = (
    <LotInRoomEntryIsland
      auction={catalogueAuction}
      artistName={artist?.name ?? null}
      buyersPremium={templateReads?.buyersPremium ?? null}
      gate={{
        hrefs: {
          sign_in: `/login?next=${encodeURIComponent(lotPath(auction))}`,
          register: parentSale ? salePath(parentSale) : lotPath(auction),
          verify: contextualIdentityOnboardingHref(lotPath(auction), "bid_gate", auction.id),
        },
        saleId: auction.saleId ?? null,
        deliveryMode: parentSale?.deliveryMode,
      }}
    />
  );

  const otherWays = isHybridSale ? (
    <LotOtherWaysToBidIsland
      saleId={auction.saleId ?? null}
      lot={{ id: auction.id, lotNumber: auction.lotNumber, title: auction.title }}
    />
  ) : undefined;

  const wayfinding = usesLotTemplate ? (
    <LotWayfinding
      backHref={catalogBackHref}
      backLabel={catalogBackLabel}
      prevHref={lotNavVM.prevHref}
      nextHref={lotNavVM.nextHref}
      positionLabel={lotNavVM.positionLabel}
      lotNumber={auction.lotNumber}
    />
  ) : (
    <MarketingDetailWayfinding
      backHref={catalogBackHref}
      backLabel={catalogBackLabel}
      actions={
        lotNavVM.prevHref || lotNavVM.nextHref ? (
          <LotPager
            prevHref={lotNavVM.prevHref}
            nextHref={lotNavVM.nextHref}
            positionLabel={lotNavVM.positionLabel}
          />
        ) : null
      }
      breadcrumbItems={breadcrumbItems}
    />
  );

  return (
    <LotPageViewerProvider lotId={auction.id} signedOut={signedOutViewer}>
      <SetMarketingHeaderTitle title={auction.title} />
      <LotPageRestoreGate returnTo={lotPath(auction)}>
        <MarketingDetailShell
          useCatalogPt={false}
          className="pt-[calc(var(--header-height)+8px)]"
          // The page shell gives the lot (and its "couldn't load" notice) the site gutter and width.
          wrapChildren={usesLotTemplate || onsiteUnavailable}
          wayfinding={wayfinding}
          wayfindingClassName="pb-2 md:pb-4"
          jsonLd={
            <script
              id={`auction-jsonld-${auction.id}`}
              type="application/ld+json"
              suppressHydrationWarning
            >
              {jsonLdText}
            </script>
          }
        >
          <ViewItemTracker
            lotId={auction.id}
            title={auction.title}
            currency={viewItemCurrency}
            {...(viewItemPriceMinor != null ? { priceMinor: viewItemPriceMinor } : {})}
          />
          <RecentlyViewedTracker lotId={auction.id} href={lotPath(auction)} title={auction.title} />
          <LotActingEntityReconcilerIsland />
          {onsiteUnavailable && auction.saleId ? (
            <LotSaleUnavailable saleId={auction.saleId} />
          ) : templateReads ? (
            <RealtimeHealthProvider>
              <LiveConnectivityNoticeProvider>
                <LotPortsProviderIsland>
                  <LotRealtimeProvider lotId={auction.id}>
                    <MaybeSaleroomLiveProvider
                      saleId={hasRoom ? auction.saleId : null}
                      initial={initialSaleroomStatus}
                    >
                      <OnlineLotLifecycleProvider
                        lot={catalogueLifecycleLot(catalogueAuction)}
                        sale={saleLifecyclePick}
                      >
                        <LotBidHistoryProviderIsland lotId={auction.id}>
                          <LotTemplate
                            {...toLotTemplateData({
                              auction,
                              lotPath: lotPath(auction),
                              shareUrl,
                              saleLifecycle: saleLifecyclePick,
                              parentSale,
                              signedIn: false,
                              watching: false,
                              artist,
                              documents: lotDocuments,
                              buyersPremium: templateReads.buyersPremium,
                              storageTerms: templateReads.storageTerms,
                              viewer: null,
                              media: mediaTreatment,
                              chargesHidden: atgReadOnlyCatalog,
                              viewingSale: atgReadOnlyCatalog ? null : (saleBundle?.sale ?? null),
                              room,
                              now: new Date(serverNow),
                            })}
                            bidEntry={bidEntry}
                            inRoomEntry={inRoomEntry}
                            otherWays={otherWays}
                            {...(atgLotState
                              ? {
                                  external: {
                                    badge: atgLotState.badge,
                                    watchable: atgResultWatchable(atgLotState.result),
                                    ...(atgLotMarker ? { marker: atgLotMarker } : {}),
                                    panel: (
                                      <AtgExternalBiddingPanel
                                        sale={saleBundle?.sale}
                                        lot={atgLotState.lot}
                                        now={new Date(serverNow)}
                                      />
                                    ),
                                  },
                                }
                              : {})}
                            banner={
                              <>
                                {showPreviewRibbon && !atgReadOnlyCatalog ? (
                                  <p className="m-0 rounded-lg bg-lax-neutral-bg px-4 py-2 text-lax-13 leading-5 text-lax-neutral-fg">
                                    Catalogue preview. Bidding opens when the sale is published.
                                  </p>
                                ) : null}
                                {hasRoom && saleroomLotRefs.length > 0 ? (
                                  <SaleroomLiveLotBanner
                                    lots={saleroomLotRefs}
                                    viewedLotId={auction.id}
                                  />
                                ) : null}
                              </>
                            }
                            supplementary={
                              <>
                                <LotConditionReportCtaIsland
                                  signedOutModel={conditionReport.session}
                                />
                                {lotStreamCtx?.showOnLotPage && saleBundle?.sale?.streamUrl ? (
                                  <div id={SALE_STREAM_ANCHOR} className="scroll-mt-24">
                                    <OnlineVideoStreamPanel
                                      streamUrl={saleBundle.sale.streamUrl}
                                      saleTitle={saleBundle.sale.title ?? auction.title}
                                      posterUrl={
                                        auction.images[0] ??
                                        saleBundle.sale.coverImages?.[0] ??
                                        null
                                      }
                                    />
                                  </div>
                                ) : null}
                              </>
                            }
                            footer={
                              <LotMoreFromRailIsland
                                rail={withRailServerNodes(rail)}
                                density="compact"
                              />
                            }
                          />
                        </LotBidHistoryProviderIsland>
                      </OnlineLotLifecycleProvider>
                    </MaybeSaleroomLiveProvider>
                  </LotRealtimeProvider>
                </LotPortsProviderIsland>
              </LiveConnectivityNoticeProvider>
            </RealtimeHealthProvider>
          ) : null}
        </MarketingDetailShell>
      </LotPageRestoreGate>
    </LotPageViewerProvider>
  );
}
