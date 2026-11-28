import { ViewItemListTracker } from "@/components/analytics/view-item-list-tracker";
import {
  AtgExternalBiddingPanel,
  isAtgReadOnlyCatalogSale,
} from "@/components/marketing/atg-external-bidding";
import { MarketingDetailShell } from "@/components/marketing/marketing-detail-shell";
import { MarketingDetailWayfinding } from "@/components/marketing/marketing-detail-wayfinding";
import { MarketingPaginationControls } from "@/components/marketing/marketing-pagination-controls";
import { SaleAnchorTabs } from "@/components/marketing/sale-anchor-tabs";
import { SaleMobileSummaryBar } from "@/components/marketing/sale-mobile-summary-bar";
import { SaleTelephoneBiddingSection } from "@/components/marketing/sale-telephone-bidding-section";
import {
  aggregateSaleEstimateTotal,
  computeEndedSaleSummary,
  mapLotToCardVM,
  mapSaleToDayGalleryVM,
  mapSaleToHeroVM,
  mapSaleToOverviewVM,
  mapSaleToPressCoverageVM,
} from "@/components/sections/saleroom/mappers";
import { SaleroomCatalogLiveShell } from "@/components/sections/saleroom/saleroom-catalog-live-shell";
import { SaleroomCatalogLotsLive } from "@/components/sections/saleroom/saleroom-catalog-lots-live";
import { SaleroomCatalogToolbarRow } from "@/components/sections/saleroom/saleroom-catalog-toolbar-row";
import { SaleroomDayGallery } from "@/components/sections/saleroom/saleroom-day-gallery";
import { SaleroomHero } from "@/components/sections/saleroom/saleroom-hero";
import { SaleroomHeroActionRow } from "@/components/sections/saleroom/saleroom-hero-action-row";
import { SaleroomHeroToolbar } from "@/components/sections/saleroom/saleroom-hero-toolbar";
import { SaleroomOverviewPanel } from "@/components/sections/saleroom/saleroom-overview-panel";
import { SaleroomPressCoverage } from "@/components/sections/saleroom/saleroom-press-coverage";
import { SaleroomRelatedAuctionsSection } from "@/components/sections/saleroom/saleroom-related-auctions-section";
import {
  atgCatalogState,
  atgDisplayLot,
  atgDisplaySale,
  atgSalePhase,
} from "@/lib/catalog/atg-catalog-display";
import { atgSaleBarPill, withAtgPhaseHero } from "@/lib/catalog/atg-sale-pill";
import {
  isPublicCatalogSale,
  viewerCanSeeNonPublicCatalog,
} from "@/lib/catalog/public-catalog-visibility";
import { getServerSaleroomStatus } from "@/lib/data/http/saleroom-status.server";
import {
  type SaleLotsPage,
  getServerSaleBidderCount,
  getServerSaleMyRegistrations,
  getServerSaleShell,
} from "@/lib/data/http/sales.server";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import { resolveActingContext } from "@/lib/legal-entity/acting-context.server";
import { resolveOrgModuleEnabledFromRequest } from "@/lib/legal-entity/org-module-host.server";
import { saleroomLotLinkParams } from "@/lib/marketing/catalog-links";
import { MARKETING_PAGE_SHELL, SALE_SECTION_SCROLL_MT } from "@/lib/marketing/chrome";
import { buildSaleAnchorTabs } from "@/lib/marketing/sale-anchor-tab-list";
import { parseSaleroomCatalogSort } from "@/lib/marketing/saleroom-catalog-sort";
import {
  SALE_CATALOG_LOAD_ALL_CAP,
  saleroomPageDataService,
} from "@/lib/marketing/saleroom-page-data.service";
import { parseUrlLayoutView } from "@/lib/preferences/resolve-layout-view";
import { resolveMarketingLayoutView } from "@/lib/preferences/resolve-marketing-layout-view.server";
import { resolveViewerParticipation } from "@/lib/presenters/viewer-participation";
import { saleFormatExplainerContextFromSale } from "@/lib/sale-format-explainer";
import { saleAllowsWebBidding } from "@/lib/sale-mode";
import { resolveSaleStreamContext } from "@/lib/sale-stream-policy";
import { metadataForNotFound, metadataForSale } from "@/lib/seo/metadata-factory";
import {
  breadcrumbJsonLd,
  itemListJsonLd,
  jsonLdScript,
  saleDayGalleryJsonLd,
  saleEventJsonLd,
  salePressJsonLd,
  saleRecordingVideoJsonLd,
} from "@/lib/seo/structured-data";
import { salePath, slugify } from "@/lib/seo/url";
import { getSiteUrl } from "@/lib/site-url";
import type { Sale } from "@auction/types";
import { cn } from "@auction/ui";
import {
  appendMarketingParamsToPath,
  appendMarketingPassthroughParams,
  parseStreamEmbedUrl,
} from "@auction/validators";
import {
  formatPostalAddressLines,
  isSaleroomDeliveryMode,
  resolveOnsiteMapUrl,
} from "@auction/validators";
import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";

export const revalidate = 60;

type PageProps = {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const CATALOG_PAGE_SIZE = 40;

function firstString(v: string | string[] | undefined): string | undefined {
  if (v === undefined) return undefined;
  return typeof v === "string" ? v : v[0];
}

function parsePage(raw: string | undefined): number {
  if (raw === "all") return 1;
  const n = Number.parseInt(raw ?? "1", 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 500) : 1;
}

function canonicalSalePathWithQuery(sale: Sale, sp: Record<string, string | string[] | undefined>) {
  const qs = new URLSearchParams();
  const page = firstString(sp.page);
  if (page) qs.set("page", page);
  const view = parseUrlLayoutView(firstString(sp.view));
  if (view) qs.set("view", view);
  appendMarketingPassthroughParams(qs, sp);
  const q = qs.toString();
  const path = salePath(sale);
  return q ? `${path}?${q}` : path;
}

function ensureCanonicalSaleSlug(
  slug: string,
  sale: Sale,
  searchParams: Record<string, string | string[] | undefined> = {},
) {
  if (slug !== slugify(sale.title)) {
    permanentRedirect(appendMarketingParamsToPath(salePath(sale), searchParams));
  }
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { id, slug } = await params;
  const sp = await searchParams;
  const shell = await getServerSaleShell(id).catch(() => null);
  if (!shell) {
    return metadataForNotFound("Sale not found");
  }
  ensureCanonicalSaleSlug(slug, shell.sale, sp);
  return metadataForSale(shell.sale, {
    hasPress: (shell.sale.pressCoverage?.length ?? 0) > 0,
    hasDayMedia:
      shell.sale.status === "ended" &&
      (shell.sale.dayImageAssets?.length ?? shell.sale.dayImages?.length ?? 0) > 0,
  });
}

export default async function SaleDetailPage({ params, searchParams }: PageProps) {
  const { id, slug } = await params;
  const sp = await searchParams;

  const pageRaw = firstString(sp.page);
  const catalogSearch = (firstString(sp.q) ?? "").trim();
  const catalogSort = parseSaleroomCatalogSort(firstString(sp.sort));
  const statusFilterRaw = firstString(sp.status);
  const statusFilter: "live" | "upcoming" | "ended" | null =
    statusFilterRaw === "live" || statusFilterRaw === "upcoming" || statusFilterRaw === "ended"
      ? statusFilterRaw
      : null;
  /** Keyword search and status chips both filter client-side, so we load the whole
   * catalogue (up to the cap) to keep matching/counts correct across every page. */
  const isCatalogLoadAll = pageRaw === "all" || catalogSearch !== "" || statusFilter != null;
  const pageNum = isCatalogLoadAll ? 1 : parsePage(pageRaw);

  const [loaded, session] = await Promise.all([
    saleroomPageDataService.loadShell({
      saleId: id,
      page: pageNum,
      sort: catalogSort,
      loadAll: isCatalogLoadAll,
      pageSize: CATALOG_PAGE_SIZE,
    }),
    getServerSessionUser(),
  ]);
  if (!loaded) notFound();
  const { shell, lotsPage, categoryLabel, categoryLabels } = loaded;
  const bundle = shell;
  const canPreviewCatalog = viewerCanSeeNonPublicCatalog(session?.role, session?.staffRole);
  if (!canPreviewCatalog && !isPublicCatalogSale(bundle.sale)) {
    notFound();
  }
  if (slug !== slugify(bundle.sale.title)) {
    permanentRedirect(canonicalSalePathWithQuery(bundle.sale, sp));
  }
  if (firstString(sp.tab) === "overview") {
    redirect(canonicalSalePathWithQuery(bundle.sale, sp));
  }

  const secondary = await saleroomPageDataService.loadSecondary(id, bundle.sale, session);
  const { follow, kycSummary, watchedLotIds, telephoneBooking } = secondary;

  const actingCtx = session
    ? await resolveActingContext(session.role, session.staffRole ?? null)
    : null;
  const orgModuleEnabled = await resolveOrgModuleEnabledFromRequest();
  const mySaleRegs = session ? await getServerSaleMyRegistrations(id).catch(() => []) : [];

  const layoutViewRaw = await resolveMarketingLayoutView({
    routeKey: "sales-lot",
    category: "lots",
    urlView: firstString(sp.view),
    user: session,
    fallback: "grid",
  });
  /** Saleroom catalogue supports grid + list only (`card` maps to grid). */
  const layoutView = layoutViewRaw === "card" ? "grid" : layoutViewRaw;

  const base = getSiteUrl();
  const viewerUserId = session?.id ?? null;
  const basePath = salePath(bundle.sale);
  const shareUrl = `${base}${basePath}`;

  const now = new Date();
  const atgState = atgCatalogState(bundle.sale);
  /** Badges, timers and filters only; bidding/registration gates keep `bundle.sale`. */
  const displaySale = atgDisplaySale(bundle.sale, now);
  const displayLots = lotsPage.items.map((lot) => atgDisplayLot(lot, bundle.sale, now));
  const liveLotsCount = displayLots.filter((l) => l.status === "active").length;
  const allLotsLoaded = isCatalogLoadAll && lotsPage.items.length >= lotsPage.total;
  const estimatedTotalLabel = allLotsLoaded
    ? aggregateSaleEstimateTotal(lotsPage.items, {
        loadedCount: lotsPage.items.length,
        totalLots: lotsPage.total,
      })
    : null;
  const endedSaleSummary =
    bundle.sale.status === "ended"
      ? computeEndedSaleSummary(bundle.sale, lotsPage.items, {
          loadedCount: lotsPage.items.length,
          totalLots: lotsPage.total,
        })
      : null;
  const registeredBidderCount = await getServerSaleBidderCount(bundle.sale.id).catch(() => null);
  const coverBlurDataURL = bundle.sale.coverImageAssets?.[0]?.blurDataURL ?? null;

  const heroVM = withAtgPhaseHero(
    mapSaleToHeroVM(displaySale, {
      totalLots: lotsPage.total,
      shareUrl,
      now,
      ...(liveLotsCount > 0 ? { liveLotsCount } : {}),
      ...(estimatedTotalLabel ? { estimatedTotalLabel } : {}),
      ...(registeredBidderCount != null && registeredBidderCount > 0
        ? { registeredBidderCount }
        : {}),
    }),
    atgSalePhase(bundle.sale, now),
  );
  const dayGalleryVM = mapSaleToDayGalleryVM(bundle.sale);
  const showDayGallery = dayGalleryVM !== null;
  const pressCoverageItems = mapSaleToPressCoverageVM(bundle.sale);
  const showPressSection = pressCoverageItems !== null && pressCoverageItems.length > 0;

  const overviewVM = mapSaleToOverviewVM(bundle.sale, {
    categoryLabel,
    categoryLabels,
    ...(endedSaleSummary ? { endedSaleSummary } : {}),
  });

  const preservedQuery: Array<[string, string]> = [["view", layoutView]];
  if (statusFilter) preservedQuery.push(["status", statusFilter]);
  if (catalogSort !== "lot") preservedQuery.push(["sort", catalogSort]);

  const catalogTotalPages = Math.max(1, Math.ceil(lotsPage.total / CATALOG_PAGE_SIZE));
  const catalogPageHref = (page: number) => {
    const qs = new URLSearchParams(preservedQuery);
    if (page > 1) qs.set("page", String(page));
    const s = qs.toString();
    return `${basePath}${s ? `?${s}` : ""}#catalog`;
  };

  const lotLinkParams = saleroomLotLinkParams(layoutView, statusFilter);

  const searchNeedle = catalogSearch.toLowerCase();
  const accumulatedLotIds = new Set<string>();
  const lotVMs = displayLots
    .filter((lot) => {
      if (accumulatedLotIds.has(lot.id)) return false;
      accumulatedLotIds.add(lot.id);
      if (statusFilter === "live" && lot.status !== "active") return false;
      if (statusFilter === "upcoming" && lot.status !== "scheduled") return false;
      if (statusFilter === "ended" && lot.status !== "ended") return false;
      if (searchNeedle && !lot.title.toLowerCase().includes(searchNeedle)) return false;
      return true;
    })
    .map((lot) =>
      mapLotToCardVM(lot, {
        viewerUserId,
        now,
        initialWatching: watchedLotIds.has(lot.id),
        catalogLinkParams: lotLinkParams,
      }),
    );

  const crumbs = breadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Calendar", path: "/sales" },
    { name: bundle.sale.title, path: basePath },
  ]);

  const itemsLd =
    lotVMs.length > 0
      ? itemListJsonLd(
          lotVMs.map((lot) => ({
            name: lot.title,
            url: `${base}${lot.href}`,
          })),
        )
      : null;
  const eventLd = saleEventJsonLd(bundle.sale);
  const saleStreamCtx = resolveSaleStreamContext({
    streamUrl: bundle.sale.streamUrl,
    status: bundle.sale.status,
    deliveryMode: bundle.sale.deliveryMode,
    saleTitle: bundle.sale.title,
    endTime: bundle.sale.endTime,
  });
  const recordingEmbed =
    saleStreamCtx.phase === "recording" && bundle.sale.streamUrl
      ? parseStreamEmbedUrl(bundle.sale.streamUrl)
      : null;
  const videoLd = recordingEmbed
    ? saleRecordingVideoJsonLd(bundle.sale, recordingEmbed.src, bundle.sale.coverImages[0] ?? null)
    : null;
  const galleryLd =
    dayGalleryVM && bundle.sale.dayImageAssets && bundle.sale.dayImageAssets.length > 0
      ? saleDayGalleryJsonLd(bundle.sale, bundle.sale.dayImageAssets)
      : null;

  const pressLd =
    showPressSection && bundle.sale.pressCoverage && bundle.sale.pressCoverage.length > 0
      ? salePressJsonLd(bundle.sale, bundle.sale.pressCoverage)
      : null;

  const jsonLdText = jsonLdScript(
    crumbs,
    eventLd,
    ...(videoLd ? [videoLd] : []),
    ...(itemsLd ? [itemsLd] : []),
    ...(galleryLd ? [galleryLd] : []),
    ...(pressLd ? [pressLd] : []),
  );

  const viewer = resolveViewerParticipation(session);
  const isAuthenticated = viewer.isAuthenticated;
  const showTelephoneBooking =
    viewer.canParticipateAsBuyer &&
    isSaleroomDeliveryMode(bundle.sale.deliveryMode) &&
    (bundle.sale.status === "scheduled" || bundle.sale.status === "active");

  const buyerEntities =
    actingCtx?.memberships
      .filter((m) => m.status === "approved" || m.status === "restricted")
      .map((m) => ({
        id: m.id,
        displayName: m.displayName,
        memberRole: m.role,
      })) ?? [];

  const registerToBidShow =
    saleAllowsWebBidding(bundle.sale.deliveryMode) &&
    (bundle.sale.status === "scheduled" || bundle.sale.status === "active") &&
    viewer.canParticipateAsBuyer;

  const myRegistrations = mySaleRegs.map((r) => ({
    buyerLegalEntityId: r.buyerLegalEntityId,
    status: r.status,
    bidLimit: r.bidLimit,
  }));

  const kycApproved = session?.kycStatus === "approved";
  const kycFeedback = kycApproved ? null : (kycSummary?.feedback ?? null);

  const hasCatalogNarrowing = statusFilter != null || catalogSearch !== "";
  const catalogSearchFilterCapped = isCatalogLoadAll && lotsPage.total > SALE_CATALOG_LOAD_ALL_CAP;

  const catalogEmptyMessage =
    catalogSearch && lotVMs.length === 0
      ? `No lots match “${catalogSearch}”.`
      : statusFilter && lotVMs.length === 0
        ? `No ${statusFilter} lots match these filters.`
        : "No lots in this section yet.";

  const catalogClearFiltersHref = hasCatalogNarrowing
    ? (() => {
        const qs = new URLSearchParams();
        if (layoutView !== "grid") qs.set("view", layoutView);
        if (catalogSort !== "lot") qs.set("sort", catalogSort);
        if (!catalogSearch && isCatalogLoadAll) qs.set("page", "all");
        else if (!catalogSearch && pageNum > 1) qs.set("page", String(pageNum));
        const q = qs.toString();
        return q ? `${basePath}?${q}` : basePath;
      })()
    : null;

  const calendarBackHref = (() => {
    const qs = new URLSearchParams();
    if (layoutView !== "grid") qs.set("view", layoutView);
    const q = qs.toString();
    return q ? `/sales?${q}` : "/sales";
  })();

  const locationLine = [bundle.sale.locationName, ...formatPostalAddressLines(bundle.sale)]
    .filter(Boolean)
    .join(", ");
  const directionsUrl = resolveOnsiteMapUrl(bundle.sale);

  const isSaleroomSale = isSaleroomDeliveryMode(bundle.sale.deliveryMode);
  const initialSaleroomStatus = isSaleroomSale
    ? await getServerSaleroomStatus(bundle.sale.id).catch(() => ({
        status: "none" as const,
        currentLotId: null,
      }))
    : { status: "none" as const, currentLotId: null };

  const atgReadOnlyCatalog = isAtgReadOnlyCatalogSale(bundle.sale);

  const catalogLotRefs = lotsPage.items.map((lot) => ({
    id: lot.id,
    lotNumber: lot.lotNumber,
    title: lot.title,
  }));

  const saleroomLotRefs = lotVMs.map((lot) => ({
    id: lot.id,
    lotNumber: lot.lotNumber ?? null,
    title: lot.title,
    href: lot.href,
    status: lot.status,
  }));

  return (
    <SaleroomCatalogLiveShell
      saleId={isSaleroomSale ? bundle.sale.id : null}
      initial={initialSaleroomStatus}
    >
      <MarketingDetailShell
        wrapChildren={false}
        jsonLd={
          <script type="application/ld+json" suppressHydrationWarning>
            {jsonLdText}
          </script>
        }
        leadingChrome={
          <SaleMobileSummaryBar
            start={bundle.sale.startTime}
            end={bundle.sale.endTime}
            status={displaySale.status}
            saleTitle={bundle.sale.title}
            deliveryMode={bundle.sale.deliveryMode}
            directionsUrl={directionsUrl}
            streamUrl={bundle.sale.streamUrl}
            sale={bundle.sale}
            locationLine={locationLine}
            canParticipate={viewer.canParticipateAsBuyer && !atgState}
            statusPill={atgSaleBarPill(atgSalePhase(bundle.sale, now)) ?? undefined}
            {...(liveLotsCount > 0 ? { liveLotsCount } : {})}
            {...(isSaleroomSale ? { saleroomLotRefs } : {})}
          />
        }
        wayfinding={
          <MarketingDetailWayfinding
            backHref={calendarBackHref}
            backLabel="Back to calendar"
            breadcrumbItems={[
              { label: "Home", href: "/" },
              { label: "Calendar", href: "/sales" },
              { label: bundle.sale.title, current: true },
            ]}
            className="pb-2"
          />
        }
        wayfindingClassName="hidden md:block"
        hero={
          <SaleroomHero
            hero={heroVM}
            backHref={calendarBackHref}
            deliveryMode={bundle.sale.deliveryMode}
            catalogLotRefs={catalogLotRefs}
            saleroomSession={isSaleroomSale ? initialSaleroomStatus : null}
            coverBlurDataURL={coverBlurDataURL}
            saleStartsSoon={
              bundle.sale.status === "scheduled" &&
              bundle.sale.startTime.getTime() > now.getTime() &&
              bundle.sale.startTime.getTime() <= now.getTime() + 7 * 24 * 60 * 60 * 1000
            }
            showOnlineBiddingGatedBadge={
              bundle.sale.deliveryMode === "hybrid" && !bundle.sale.allowOnlineBidsBeforeGoLive
            }
            explainerContext={saleFormatExplainerContextFromSale(bundle.sale)}
            toolbar={<SaleroomHeroToolbar shareUrl={shareUrl} shareTitle={bundle.sale.title} />}
            actions={
              atgReadOnlyCatalog ? (
                <AtgExternalBiddingPanel sale={bundle.sale} now={now} />
              ) : (
                <SaleroomHeroActionRow
                  hero={heroVM}
                  isAuthenticated={isAuthenticated}
                  deliveryMode={bundle.sale.deliveryMode}
                  saleId={bundle.sale.id}
                  saleHref={basePath}
                  initialFollowing={bundle.viewer?.isFollowing ?? follow.isFollowing ?? false}
                  registerToBid={{
                    show: registerToBidShow,
                    buyerEntities,
                    myRegistrations,
                    kycApproved,
                    kycFeedback,
                    orgModuleEnabled,
                    saleCurrency: "GBP",
                  }}
                  hasApprovedRegistration={myRegistrations.some((r) => r.status === "approved")}
                />
              )
            }
          />
        }
      >
        <SaleAnchorTabs
          tabs={buildSaleAnchorTabs({
            showTelephone: showTelephoneBooking,
            showGallery: showDayGallery,
            showPress: showPressSection,
          })}
        />

        <section
          id="catalog"
          className={cn(
            MARKETING_PAGE_SHELL,
            SALE_SECTION_SCROLL_MT,
            "pb-0 pt-[var(--section-spacing-tight)]",
          )}
        >
          <ViewItemListTracker
            listId={`sale:${bundle.sale.id}`}
            listName={bundle.sale.title}
            itemIds={lotVMs.map((l) => l.id)}
          />
          <SaleroomCatalogToolbarRow
            basePath={basePath}
            layoutView={layoutView}
            countLabel={
              catalogSearchFilterCapped
                ? hasCatalogNarrowing && lotVMs.length !== lotsPage.items.length
                  ? `${lotVMs.length} matching · first ${SALE_CATALOG_LOAD_ALL_CAP} of ${lotsPage.total} lots`
                  : `First ${SALE_CATALOG_LOAD_ALL_CAP} of ${lotsPage.total} lots`
                : hasCatalogNarrowing && lotVMs.length !== lotsPage.total
                  ? `${lotVMs.length} matching · ${lotsPage.total} in sale`
                  : `${lotsPage.total} lots`
            }
            resultCountLabel={lotVMs.length === 1 ? "Show 1 lot" : `Show ${lotVMs.length} lots`}
          />
          {catalogSearchFilterCapped ? (
            <p className="mb-4 text-sm text-on-surface-variant">
              Search and status filters apply to the first {SALE_CATALOG_LOAD_ALL_CAP} lots of{" "}
              {lotsPage.total} in this sale.
            </p>
          ) : null}
          <SaleroomCatalogLotsLive
            view={layoutView}
            lots={lotVMs}
            isAuthenticated={isAuthenticated}
            canParticipate={viewer.canParticipateAsBuyer && !atgState}
            emptyMessage={catalogEmptyMessage}
            clearFiltersHref={catalogClearFiltersHref}
          />
          {isCatalogLoadAll ? null : (
            <MarketingPaginationControls
              ariaLabel="Catalogue pagination"
              currentPage={pageNum}
              totalPages={catalogTotalPages}
              getPageHref={catalogPageHref}
              className="mt-12 border-t border-border-hairline pt-10"
              scroll={false}
            />
          )}
        </section>

        {showDayGallery && dayGalleryVM ? (
          <section
            id="gallery"
            className={cn(
              MARKETING_PAGE_SHELL,
              SALE_SECTION_SCROLL_MT,
              "pb-0 pt-[var(--section-spacing)]",
            )}
            aria-label="Auction day media"
          >
            <SaleroomDayGallery vm={dayGalleryVM} />
          </section>
        ) : null}

        {showPressSection && pressCoverageItems ? (
          <section
            id="press"
            className={cn(
              MARKETING_PAGE_SHELL,
              SALE_SECTION_SCROLL_MT,
              "pb-0 pt-[var(--section-spacing)]",
            )}
            aria-label="Press coverage"
          >
            <SaleroomPressCoverage items={pressCoverageItems} />
          </section>
        ) : null}

        {showTelephoneBooking ? (
          <SaleTelephoneBiddingSection
            saleId={bundle.sale.id}
            saleTitle={bundle.sale.title}
            loginNextPath={basePath}
            isAuthenticated={isAuthenticated}
            kycApproved={kycApproved}
            mobile={session?.phoneNumber ?? session?.mobile ?? null}
            phoneNumberVerified={session?.phoneNumberVerified === true}
            {...(session?.mobileDisplay ? { mobileDisplay: session.mobileDisplay } : {})}
            buyerEntities={buyerEntities}
            existingBooking={telephoneBooking}
            orgModuleEnabled={orgModuleEnabled}
          />
        ) : null}

        <section
          id="overview"
          className={cn(
            MARKETING_PAGE_SHELL,
            SALE_SECTION_SCROLL_MT,
            "pb-0 pt-[var(--section-spacing)]",
          )}
          aria-label="Additional sale information"
        >
          <SaleroomOverviewPanel overview={overviewVM} sale={bundle.sale} />
        </section>

        <SaleroomRelatedAuctionsSection relatedSales={secondary.relatedSales} />
      </MarketingDetailShell>
    </SaleroomCatalogLiveShell>
  );
}

export type { SaleLotsPage };
