import {
  atgCatalogState,
  atgDisplaySale,
  atgHeroFacts,
  atgSalePhase,
  atgSalePill,
} from "@/lib/catalog/atg-catalog-display";
import { atgPhaseMarker } from "@/lib/catalog/atg-public-copy";
import type { KycUserFeedbackDto } from "@/lib/data/dto/dashboard-dtos";
import type { SaleLotsPage, SaleShell } from "@/lib/data/http/sales.server";
import { type SaleHangVM, buildSaleHang } from "@/lib/hang/sale-hang";
import { saleroomLotLinkParams } from "@/lib/marketing/catalog-links";
import type {
  SaleViewerVM,
  SaleroomBuyerEntity,
  SaleroomMyRegistration,
  SaleroomRegistrationPaused,
} from "@/lib/marketing/sale-viewer";
import type { SaleroomPublicSecondaryData } from "@/lib/marketing/saleroom-page-data.service";
import {
  CATALOG_LOAD_ALL_BATCH,
  SALE_CATALOG_LOAD_ALL_CAP,
} from "@/lib/marketing/saleroom-page-data.service";
import {
  SALEROOM_CATALOG_PAGE_SIZE,
  type SaleroomPageQuery,
} from "@/lib/marketing/saleroom-page.query";
import type { SaleroomStatusCounts } from "@/lib/marketing/saleroom-status-counts";
import {
  type SaleCatalogueLiveRead,
  pendingCardVM,
  saleCatalogueLiveReads,
} from "@/lib/marketing/saleroom/card-live-state";
import {
  type CatalogueControls,
  catalogueControls,
} from "@/lib/marketing/saleroom/catalogue-controls";
import {
  type CatalogueRow,
  mergeCatalogueRows,
  withdrawnRowsFor,
} from "@/lib/marketing/saleroom/catalogue-rows";
import {
  aggregateSaleEstimateTotal,
  mapLotToCardVM,
  mapSaleToDayGalleryVM,
  mapSaleToHeroVM,
  mapSaleToOverviewVM,
  mapSaleToPressCoverageVM,
} from "@/lib/marketing/saleroom/mappers";
import { atgOverviewHasContent } from "@/lib/marketing/saleroom/overview-content";
import {
  CANCELLED_SALE_BAND,
  type ResultsBandVM,
  buildResultsBand,
} from "@/lib/marketing/saleroom/results-band";
import {
  type CataloguePreparingVM,
  type SalePageState,
  cataloguePreparingCopy,
  resolveSalePageState,
} from "@/lib/marketing/saleroom/sale-page-state";
import type {
  DayGalleryVM,
  PressCoverageVM,
  SaleHeroVM,
  SaleLotCardVM,
  SaleOverviewVM,
} from "@/lib/marketing/saleroom/view-models";
import { toDayMediaSlides } from "@/lib/media/day-media-slides";
import { formatSaleLotTotalLabel } from "@/lib/sale-list-row";
import type { PublicSaleroomSessionStatus } from "@/lib/saleroom/public-session-status";
import { salePath } from "@/lib/seo/url";
import { getSiteUrl } from "@/lib/site-url";
import type { LotMediaTreatmentIndex } from "@auction/domain";
import { countableLotCount } from "@auction/domain/sale-public-state";
import { SALE_FORMAT_WORDS } from "@auction/domain/sale-words";
import { showResultsLabel } from "@auction/marketing-ui/filter-sheet-results-label";
import type { Lot, Sale } from "@auction/types";
import {
  formatPostalAddressLines,
  isSaleroomDeliveryMode,
  resolveOnsiteMapUrl,
} from "@auction/validators";

export type {
  SaleroomBuyerEntity,
  SaleroomMyRegistration,
  SaleroomRegistrationPaused,
} from "@/lib/marketing/sale-viewer";

export type SaleroomDetailPageVM = {
  sale: Sale;
  shell: SaleShell;
  lotsPage: SaleLotsPage;
  query: SaleroomPageQuery;
  layoutView: "grid" | "list";
  basePath: string;
  shareUrl: string;
  now: Date;
  heroVM: SaleHeroVM;
  dayGalleryVM: DayGalleryVM | null;
  showDayGallery: boolean;
  pressCoverageItems: PressCoverageVM[] | null;
  showPressSection: boolean;
  overviewVM: SaleOverviewVM;
  lotVMs: SaleLotCardVM[];
  /** The catalogue in the order it is shown: lots, with withdrawn lots at their place. */
  catalogueRows: CatalogueRow<SaleLotCardVM>[];
  /** The catalogue pages behind the cards, read again no-store in the browser to fill them. */
  catalogueLiveReads: SaleCatalogueLiveRead[];
  /** What the sale page is before its sections: the catalogue, or a promise of lots. */
  pageState: SalePageState;
  /** Which catalogue controls this sale's size earns. */
  controls: CatalogueControls;
  /** Lots per status for the status options; null when the page holds only part of the sale. */
  statusCounts: SaleroomStatusCounts | null;
  /** The hang that opens the catalogue; null when there is nothing honest to hang. */
  hang: SaleHangVM | null;
  /** Server results of an ended sale, shown above the catalogue. */
  resultsBand: ResultsBandVM | null;
  /** Words for a scheduled sale whose lots are not online yet. */
  preparing: CataloguePreparingVM | null;
  /** Sale is selling on ATG: the page is a read-only catalogue that links out to bid. */
  atgReadOnly: boolean;
  /** The overview section and its tab; a sale run on ATG has one only when it has something to say. */
  showOverview: boolean;
  /** Sale status for badges and timers; ATG-owned drafts read as upcoming, live or ended. */
  displayStatus: Sale["status"];
  /** Buyer actions on lax.bid; always false for ATG-owned sales. */
  canParticipate: boolean;
  liveLotsCount: number;
  catalogTotalPages: number;
  catalogPageHref: (page: number) => string;
  catalogEmptyMessage: string;
  catalogClearFiltersHref: string | null;
  catalogSearchFilterCapped: boolean;
  hasCatalogNarrowing: boolean;
  countLabel: string;
  resultCountLabel: string;
  calendarBackHref: string;
  locationLine: string;
  directionsUrl: string | null;
  isSaleroomSale: boolean;
  initialSaleroomStatus: PublicSaleroomSessionStatus;
  catalogLotRefs: Array<{ id: string; lotNumber: number | null; title: string }>;
  saleroomLotRefs: Array<{
    id: string;
    lotNumber: number | null;
    title: string;
    href: string;
    status: Lot["status"];
  }>;
  coverBlurDataURL: string | null;
  saleStartsSoon: boolean;
  showOnlineBiddingGatedBadge: boolean;
  /** Who is looking: signed out in the cached render, replaced in the browser from `/me`. */
  viewer: SaleViewerVM;
  isAuthenticated: boolean;
  /** The sale takes telephone bids now (saleroom sale, scheduled or live); the person aside. */
  telephoneSale: boolean;
  /** The sale takes web registrations now; the person aside. */
  registerToBidSale: boolean;
  showTelephoneBooking: boolean;
  buyerEntities: SaleroomBuyerEntity[];
  /** Organisations the person registers for as a buyer agent whose state closes bidding, and why. */
  registrationPaused: SaleroomRegistrationPaused[];
  registerToBidShow: boolean;
  myRegistrations: SaleroomMyRegistration[];
  kycApproved: boolean;
  kycFeedback: KycUserFeedbackDto | null;
  orgModuleEnabled: boolean;
  relatedSales: SaleroomPublicSecondaryData["relatedSales"];
  telephoneBooking: SaleViewerVM["telephoneBooking"];
  initialFollowing: boolean;
  breadcrumbItems: Array<{ label: string; href?: string; current?: boolean }>;
};

export type BuildSaleroomPageVMInput = {
  shell: SaleShell;
  lotsPage: SaleLotsPage;
  filteredLots: Lot[];
  secondary: SaleroomPublicSecondaryData;
  query: SaleroomPageQuery;
  layoutView: "grid" | "list";
  /** `SIGNED_OUT_SALE_VIEWER` for the cached render. */
  viewer: SaleViewerVM;
  registeredBidderCount: number | null;
  initialSaleroomStatus: PublicSaleroomSessionStatus;
  categoryLabel: string | null;
  categoryLabels: string[];
  /** The lots the hang chooses from (display copies); empty when the page is filtered or paged. */
  hangLots?: readonly Lot[];
  /** How each department shows its lots on a card. */
  treatments?: LotMediaTreatmentIndex;
  statusCounts?: SaleroomStatusCounts | null;
  now?: Date;
};

export function buildSaleroomPageVM(input: BuildSaleroomPageVMInput): SaleroomDetailPageVM {
  const {
    shell,
    lotsPage,
    filteredLots,
    secondary,
    query,
    layoutView,
    viewer,
    registeredBidderCount,
    initialSaleroomStatus,
    categoryLabel,
    categoryLabels,
    hangLots = [],
    treatments,
  } = input;
  const now = input.now ?? new Date();
  // The page presents the sale by its public status; what the page is (`pageState`) still follows
  // the stored one, so a sale cancelled by withdrawal keeps its catalogue.
  const bundle =
    shell.publicStatus === shell.sale.status
      ? shell
      : { ...shell, sale: { ...shell.sale, status: shell.publicStatus } };
  const isCancelled = bundle.sale.status === "cancelled";
  const offeredLotCount = countableLotCount(lotsPage.total, shell.withdrawnLotCount);
  const atgState = atgCatalogState(bundle.sale);
  /** Badges, timers and filters only; bidding and registration gates keep `bundle.sale`. */
  const displaySale = atgDisplaySale(bundle.sale, now);
  const base = getSiteUrl();
  const basePath = salePath(bundle.sale);
  const shareUrl = `${base}${basePath}`;

  // Lots open for bids now, as the API counted them for the whole sale. Unknown reads as none, and
  // none is never shown. The public sale page is cached (PUBLIC_PAGE_REVALIDATE_SECONDS), so the
  // count shown in the hero and the mobile summary bar can lag by up to that window.
  const liveLotsCount = shell.openLotCount ?? 0;
  const allLotsLoaded = query.isCatalogLoadAll && lotsPage.items.length >= lotsPage.total;
  const estimatedTotalLabel = allLotsLoaded
    ? aggregateSaleEstimateTotal(lotsPage.items, {
        loadedCount: lotsPage.items.length,
        totalLots: lotsPage.total,
      })
    : null;
  const coverBlurDataURL = bundle.sale.coverImageAssets?.[0]?.blurDataURL ?? null;

  const heroBase = mapSaleToHeroVM(displaySale, {
    totalLots: offeredLotCount,
    withdrawnLots: shell.withdrawnLotCount,
    shareUrl,
    now,
    ...(liveLotsCount > 0 ? { liveLotsCount } : {}),
    ...(estimatedTotalLabel ? { estimatedTotalLabel } : {}),
    ...(registeredBidderCount != null && registeredBidderCount > 0
      ? { registeredBidderCount }
      : {}),
  });
  // Lots of an ATG sale close one by one on ATG, so once they have started closing the
  // page shows no "Closes in" clock of its own.
  const atgHero = atgHeroFacts(bundle.sale);
  const atgPill = atgSalePill(bundle.sale, now);
  const atgMarker = atgPhaseMarker(atgSalePhase(bundle.sale, now));
  const heroVM = atgHero
    ? {
        ...heroBase,
        endTime: null,
        // A sale run on ATG is an online timed sale whatever its LAX record says: never "In the room".
        formatLabel: SALE_FORMAT_WORDS.online.label,
        placeLabel: null,
        deliveryMode: "online" as const,
        external: atgHero,
        ...(atgPill ? { statePill: atgPill } : {}),
        ...(atgMarker ? { platformMarker: atgMarker } : {}),
      }
    : heroBase;
  const dayGallery = mapSaleToDayGalleryVM(bundle.sale);
  // The viewer's slides are built here, on the server, so no slide code ships to the sale page.
  const dayGalleryVM: DayGalleryVM | null = dayGallery && {
    ...dayGallery,
    slides: toDayMediaSlides(
      dayGallery.items,
      (i) => `${dayGallery.saleTitle} — auction day photo ${i + 1}`,
    ),
  };
  const showDayGallery = dayGalleryVM !== null;
  const pressCoverageItems = mapSaleToPressCoverageVM(bundle.sale);
  const showPressSection = pressCoverageItems !== null && pressCoverageItems.length > 0;

  const overviewVM = mapSaleToOverviewVM(bundle.sale, {
    categoryLabel,
    categoryLabels,
  });

  const preservedQuery: Array<[string, string]> = [["view", layoutView]];
  if (query.statusFilter) preservedQuery.push(["status", query.statusFilter]);
  if (query.catalogSort !== "lot") preservedQuery.push(["sort", query.catalogSort]);

  const catalogTotalPages = Math.max(1, Math.ceil(lotsPage.total / SALEROOM_CATALOG_PAGE_SIZE));
  const catalogPageHref = (page: number) => {
    const qs = new URLSearchParams(preservedQuery);
    if (page > 1) qs.set("page", String(page));
    const s = qs.toString();
    return `${basePath}${s ? `?${s}` : ""}#catalog`;
  };

  const lotLinkParams = saleroomLotLinkParams(layoutView, query.statusFilter);
  // The page is built from cached reads, so the cards carry no bid state (CO-7): price line,
  // status, close and result are placeholders the browser fills from a no-store read of the same
  // catalogue pages (`catalogueLiveReads`). An ATG sale's cards say where to bid or the ATG
  // result, which is not LAX bid state, so they are drawn as they are.
  const lotVMs = filteredLots.map((lot) => {
    const card = mapLotToCardVM(lot, {
      viewerUserId: null,
      now,
      initialWatching: viewer.watchedLotIds.includes(lot.id),
      catalogLinkParams: lotLinkParams,
      premiumSale: bundle.sale,
      timeZone: bundle.sale.timeZone,
      ...(treatments ? { treatments } : {}),
    });
    return atgState ? card : pendingCardVM(card);
  });
  const catalogueLiveReads = atgState
    ? []
    : saleCatalogueLiveReads({
        loadAll: query.isCatalogLoadAll,
        page: query.pageNum,
        pageSize: SALEROOM_CATALOG_PAGE_SIZE,
        sort: query.catalogSort,
        total: lotsPage.total,
        loadAllBatch: CATALOG_LOAD_ALL_BATCH,
        loadAllCap: SALE_CATALOG_LOAD_ALL_CAP,
      });

  const withdrawnRows = withdrawnRowsFor(lotsPage.withdrawn, {
    statusFilter: query.statusFilter,
    catalogSearch: query.catalogSearch,
  });
  const catalogueRows = mergeCatalogueRows(lotVMs, withdrawnRows, query.catalogSort);
  const shownCount = catalogueRows.length;
  const pageState = resolveSalePageState({
    status: shell.sale.status,
    lotCount: lotsPage.total,
  });
  const hang =
    pageState === "catalogue"
      ? buildSaleHang({
          sale: bundle.sale,
          lots: hangLots,
          lotCount: offeredLotCount,
          status: displaySale.status,
          now,
        })
      : null;
  const resultsBand = isCancelled
    ? CANCELLED_SALE_BAND
    : buildResultsBand(shell.resultsSummary, lotsPage.items);

  const isAuthenticated = viewer.isAuthenticated;
  const telephoneSale =
    isSaleroomDeliveryMode(bundle.sale.deliveryMode) &&
    (bundle.sale.status === "scheduled" || bundle.sale.status === "active");
  const showTelephoneBooking = viewer.canParticipateAsBuyer && telephoneSale;

  // Every sale registers online, in-room ones included: bidders sort identity and paddle ahead of
  // the day, which absentee and telephone bids need too.
  const registerToBidSale = bundle.sale.status === "scheduled" || bundle.sale.status === "active";
  const registerToBidShow = registerToBidSale && viewer.canParticipateAsBuyer;

  const hasCatalogNarrowing = query.statusFilter != null || query.catalogSearch !== "";
  const catalogSearchFilterCapped =
    query.isCatalogLoadAll && lotsPage.total > SALE_CATALOG_LOAD_ALL_CAP;

  const catalogEmptyMessage =
    query.catalogSearch && shownCount === 0
      ? `No lots match “${query.catalogSearch}”.`
      : query.statusFilter && shownCount === 0
        ? `No ${query.statusFilter} lots match these filters.`
        : "No lots in this section yet.";

  const catalogClearFiltersHref = hasCatalogNarrowing
    ? (() => {
        const qs = new URLSearchParams();
        if (layoutView !== "grid") qs.set("view", layoutView);
        if (query.catalogSort !== "lot") qs.set("sort", query.catalogSort);
        if (!query.catalogSearch && query.isCatalogLoadAll) qs.set("page", "all");
        else if (!query.catalogSearch && query.pageNum > 1) qs.set("page", String(query.pageNum));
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

  const countLabel = catalogSearchFilterCapped
    ? hasCatalogNarrowing && shownCount !== lotsPage.items.length + lotsPage.withdrawn.length
      ? `${shownCount} matching · first ${SALE_CATALOG_LOAD_ALL_CAP} of ${lotsPage.total} lots`
      : `First ${SALE_CATALOG_LOAD_ALL_CAP} of ${lotsPage.total} lots`
    : hasCatalogNarrowing && shownCount !== lotsPage.total
      ? `${shownCount} matching · ${offeredLotCount} in sale`
      : formatSaleLotTotalLabel(offeredLotCount, shell.withdrawnLotCount);

  return {
    sale: bundle.sale,
    shell: bundle,
    lotsPage,
    query,
    layoutView,
    basePath,
    shareUrl,
    now,
    heroVM,
    dayGalleryVM,
    showDayGallery,
    pressCoverageItems,
    showPressSection,
    overviewVM,
    lotVMs,
    catalogueRows,
    catalogueLiveReads,
    pageState,
    // Nothing in a cancelled sale can be filtered or sorted: its lots are all withdrawn.
    controls: catalogueControls(isCancelled ? 0 : lotsPage.total),
    statusCounts: input.statusCounts ?? null,
    resultsBand,
    hang,
    preparing: pageState === "preparing" ? cataloguePreparingCopy(bundle.sale, now) : null,
    atgReadOnly: atgState != null,
    showOverview: atgState == null || atgOverviewHasContent(overviewVM),
    displayStatus: displaySale.status,
    canParticipate: viewer.canParticipateAsBuyer && !atgState,
    liveLotsCount,
    catalogTotalPages,
    catalogPageHref,
    catalogEmptyMessage,
    catalogClearFiltersHref,
    catalogSearchFilterCapped,
    hasCatalogNarrowing,
    countLabel,
    resultCountLabel: showResultsLabel(shownCount),
    calendarBackHref,
    locationLine,
    directionsUrl,
    isSaleroomSale,
    initialSaleroomStatus,
    catalogLotRefs,
    saleroomLotRefs,
    coverBlurDataURL,
    saleStartsSoon:
      bundle.sale.status === "scheduled" &&
      bundle.sale.startTime.getTime() > now.getTime() &&
      bundle.sale.startTime.getTime() <= now.getTime() + 7 * 24 * 60 * 60 * 1000,
    showOnlineBiddingGatedBadge:
      bundle.sale.deliveryMode === "hybrid" && !bundle.sale.allowOnlineBidsBeforeGoLive,
    viewer,
    isAuthenticated,
    telephoneSale,
    registerToBidSale,
    showTelephoneBooking,
    buyerEntities: viewer.buyerEntities,
    registrationPaused: viewer.registrationPaused,
    registerToBidShow,
    myRegistrations: viewer.myRegistrations,
    kycApproved: viewer.kycApproved,
    kycFeedback: viewer.kycFeedback,
    orgModuleEnabled: viewer.orgModuleEnabled,
    relatedSales: secondary.relatedSales,
    telephoneBooking: viewer.telephoneBooking,
    initialFollowing: viewer.isFollowing,
    breadcrumbItems: [
      { label: "Home", href: "/" },
      { label: "Calendar", href: "/sales" },
      { label: bundle.sale.title, current: true },
    ],
  };
}
