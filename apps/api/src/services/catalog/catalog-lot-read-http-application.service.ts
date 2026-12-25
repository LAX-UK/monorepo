import type { Database } from "@auction/db";
import type {
  IInvoicedSalePriceReader,
  ILegalEntityRepository,
} from "@auction/persistence/interfaces";
import {
  type Lot,
  type UserRole,
  normalizeUserRoleOrClient,
  roleHasCapability,
} from "@auction/types";
import {
  isPublicCatalogueLot,
  isWithdrawnLot,
  viewerCanSeeNonPublicCatalog,
} from "@auction/validators";
import { canReadCatalogueAdmin } from "../../lib/catalogue-auth.js";
import { invoicedSalePricesOf } from "../../lib/invoiced-sale-prices.js";
import { listLotDocumentsPublic } from "../../lib/list-lot-documents-public.js";
import { computeLotCheckoutPricing } from "../../lib/lot-checkout-pricing.js";
import { buildLotDetailBiddingView } from "../../lib/lot-detail-bidding-view.js";
import { maskLotForPublicView, presentCatalogueRowForPublic } from "../../lib/lot-public-view.js";
import { loadSalesForLots, withSaleTimeZone } from "../../lib/lot-sale-time-zone.js";
import { lotsWithCheckoutPricing } from "../../lib/lots-with-checkout-pricing.js";
import { mapLotToStaffListRow, mapLotToSummary } from "../../lib/mappers.js";
import { presentLotImages } from "../../lib/media-presenters.js";
import { ANONYMOUS_LOT_VIEWER, type LotViewer } from "../../lib/public-lot-parties.js";
import {
  type StorageTermsInForce,
  listPlaceStorageTerms,
  storageTermsTextForVenue,
} from "../../lib/public-storage-terms.js";
import { buildConnectRequiredByLotId } from "../../lib/seller-connect-readiness.js";
import {
  checkoutPricingFromInvoicedSale,
  invoicedBuyersPremiumTerms,
} from "../../lib/stored-checkout-pricing.js";
import type { CachedCatalogueListService } from "../cached-catalogue-list.service.js";
import {
  type ICatalogLotReadHttpApplicationService,
  MORE_FROM_SELLER_LIMIT,
} from "../interfaces/catalog-routes/catalog-lot-read-http.js";
import type {
  CatalogHttpJson,
  CatalogViewerContext,
} from "../interfaces/catalog-routes/catalog-read-http.js";
import type { ILotService } from "../interfaces/lot-service.js";
import type { ILotSoftDeleteService } from "../interfaces/lot-soft-delete.js";
import type { IMediaAssetEnricher } from "../interfaces/media-asset-enricher.js";
import type { IMediaUrlResolver } from "../interfaces/media-url-resolver.js";
import type { IObjectStorage } from "../interfaces/object-storage.js";
import type { ISaleService } from "../interfaces/sale-service.js";
import type { IStripeConnectService } from "../interfaces/stripe-connect.js";
import type { LotLifecycleQueryService } from "../lot-lifecycle-query.service.js";
import type { ILotStaffReadService } from "../lot-staff-read.service.js";

/** The lot's place in its sale's featured list, counted from 1; null when it is not in it. */
function featuredRankOf(featuredLotIds: readonly string[] | undefined, lotId: string) {
  const index = featuredLotIds?.indexOf(lotId) ?? -1;
  return index < 0 ? null : index + 1;
}

export class CatalogLotReadHttpApplicationService implements ICatalogLotReadHttpApplicationService {
  constructor(
    private readonly lotService: ILotService,
    private readonly saleService: ISaleService,
    private readonly lotSoftDeleteService: ILotSoftDeleteService,
    private readonly lotLifecycleQueryService: LotLifecycleQueryService,
    private readonly cachedCatalogueListService: CachedCatalogueListService,
    private readonly stripeConnectService: IStripeConnectService,
    private readonly legalEntityRepository: ILegalEntityRepository,
    private readonly mediaUrlResolver: IMediaUrlResolver,
    private readonly mediaAssetEnricher: IMediaAssetEnricher,
    private readonly db: Database,
    private readonly objectStorage: IObjectStorage,
    private readonly now: () => Date = () => new Date(),
    /** Sold lots show what their invoice charged; unset, they are priced under today's rules. */
    private readonly invoicedSalePrices: IInvoicedSalePriceReader | null = null,
    /** The terms in force at a place; unset, lot pages and the places list carry none. */
    private readonly storageTerms: StorageTermsInForce | null = null,
    /** What the staff state rule reads of lots on ATG; unset, staff lists carry none. */
    private readonly lotStaffRead: ILotStaffReadService | null = null,
  ) {}

  async listLots(input: {
    query: Parameters<ICatalogLotReadHttpApplicationService["listLots"]>[0]["query"];
    viewer: CatalogViewerContext;
  }): Promise<CatalogHttpJson> {
    const { query, viewer } = input;
    const viewerRole = normalizeUserRoleOrClient(viewer.role);
    const staff = viewer.staffRoles;

    if (query.needsPhotos === "1" && !canReadCatalogueAdmin(viewerRole, staff)) {
      return { status: 403, body: { error: "Forbidden" } };
    }

    // A list by consignor is the consignor's own page: it is kept for a member of that account.
    const memberAccountIds = await this.memberAccountsAmong([query.sellerId], viewer);

    const staffStatus = query.staffStatus === "1" && canReadCatalogueAdmin(viewerRole, staff);
    const buildPayload = async () => {
      const resolveImages = query.resolveImages !== "0";
      const { data } = await this.lotService.listLotsForPublicApi(
        {
          status: query.statuses ? undefined : query.status,
          statuses: query.statuses,
          categoryId: query.categoryId,
          categoryIds: query.categoryIds,
          ids: query.ids,
          sellerLegalEntityId: query.sellerId,
          winnerId: query.winnerId,
          saleId: query.saleId,
          artistId: query.artistId,
          endYear: query.endYear,
          search: query.q,
          endingWithinHours: query.endingWithinHours,
          sort: query.sort,
          limit: query.limit,
          offset: query.offset,
          ...(query.needsPhotos === "1" ? { needsPhotos: true } : {}),
          ...(staffStatus ? { staffNow: this.now() } : {}),
          resolveImages,
        },
        viewer.role ?? undefined,
        viewer.staffRoles ?? undefined,
        memberAccountIds,
      );
      const canSeeLifecycle = canReadCatalogueAdmin(viewerRole, staff);
      let rows = data;
      if (canSeeLifecycle && data.length > 0) {
        const snapshots = await this.lotLifecycleQueryService.getSnapshotsForLots(
          data.map((l) => l.id),
        );
        rows = data.map((lotRow) => {
          const snap = snapshots.get(lotRow.id);
          if (!snap) return lotRow;
          return {
            ...lotRow,
            lifecycleSummary: {
              lastEventType: snap.lastEventType,
              lastEventAt: snap.lastEventAt.toISOString(),
              returnCount: snap.returnCount,
            },
          };
        });
      }
      if (roleHasCapability(viewerRole, "auction.manage", staff) && rows.length > 0) {
        const staffRows = rows as Lot[];
        const eligibilityByLot =
          await this.lotSoftDeleteService.getDeleteEligibilityBatch(staffRows);
        rows = staffRows.map((lotRow) => {
          if (lotRow.status !== "draft" && lotRow.status !== "scheduled") {
            return lotRow;
          }
          const deleteEligibility = eligibilityByLot.get(lotRow.id);
          return deleteEligibility ? { ...lotRow, deleteEligibility } : lotRow;
        });
      }

      if (canSeeLifecycle && rows.length > 0) {
        const staffRows = rows as Lot[];
        const connectEnforced = this.stripeConnectService.isConfigured();
        const connectByLot = await buildConnectRequiredByLotId(
          staffRows,
          this.legalEntityRepository,
          connectEnforced,
        );
        rows = staffRows.map((lotRow) => ({
          ...lotRow,
          connectRequired: connectByLot.get(lotRow.id) ?? false,
        }));
        const saleById = await loadSalesForLots({ saleService: this.saleService }, rows);
        const atgReads = await this.lotStaffRead?.forLots(staffRows, saleById);
        const withZone = staffRows.map((lotRow) => {
          const zoned = withSaleTimeZone(
            lotRow,
            lotRow.saleId ? (saleById.get(lotRow.saleId) ?? null) : null,
          );
          const read = atgReads?.get(lotRow.id);
          const sale = lotRow.saleId ? (saleById.get(lotRow.saleId) ?? null) : null;
          const featured = sale
            ? {
                saleStatus: sale.status,
                saleFeaturedCount: (sale.featuredLotIds ?? []).length,
                featuredRank: featuredRankOf(sale.featuredLotIds, lotRow.id),
              }
            : {};
          return { ...zoned, ...featured, ...(read ? { staff: read } : {}) };
        });
        return { data: withZone.map(mapLotToStaffListRow) };
      }

      const withPricing = await lotsWithCheckoutPricing(
        { saleService: this.saleService, invoicedSalePrices: this.invoicedSalePrices },
        rows,
      );
      return { data: withPricing.map(mapLotToSummary) };
    };

    const canUseCache = viewer.userId == null && query.needsPhotos !== "1";
    if (canUseCache) {
      // Staff-only filters are ignored for the public, so they must not make cache entries.
      const { staffStatus: _staffStatus, ...publicQuery } = query;
      const key = this.cachedCatalogueListService.buildKey("lots", publicQuery);
      const payload = await this.cachedCatalogueListService.getOrLoad(key, buildPayload);
      return { status: 200, body: payload };
    }

    return { status: 200, body: await buildPayload() };
  }

  async archiveSummary(input: { endYear?: number | undefined }): Promise<CatalogHttpJson> {
    const { total, count } = await this.lotService.archiveEndedSummary({
      endYear: input.endYear,
    });
    return {
      status: 200,
      body: { data: { totalHammer: total, endedLotCount: count } },
    };
  }

  async archiveCount(input: {
    categoryId?: string | undefined;
    categoryIds?: string[] | undefined;
    endYear?: number | undefined;
  }): Promise<CatalogHttpJson> {
    const count = await this.lotService.countMatching({
      status: "ended",
      categoryId: input.categoryId,
      categoryIds: input.categoryIds,
      endYear: input.endYear,
    });
    return { status: 200, body: { count } };
  }

  async countLots(input: {
    query: Parameters<ICatalogLotReadHttpApplicationService["countLots"]>[0]["query"];
    viewer: CatalogViewerContext;
  }): Promise<CatalogHttpJson> {
    const q = input.query;
    const viewerRole = (input.viewer.role ?? "client") as UserRole;
    const viewerStaffRoles = input.viewer.staffRoles;
    const canSeeNonPublic = viewerCanSeeNonPublicCatalog(viewerRole, viewerStaffRoles);
    const count = await this.lotService.countMatching({
      ...(q.status ? { status: q.status } : {}),
      ...(q.statuses ? { statuses: q.statuses } : {}),
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.categoryIds ? { categoryIds: q.categoryIds } : {}),
      ...(q.q ? { search: q.q } : {}),
      ...(q.endingWithinHours !== undefined ? { endingWithinHours: q.endingWithinHours } : {}),
      ...(q.endYear !== undefined ? { endYear: q.endYear } : {}),
      ...(canSeeNonPublic ? {} : { requirePublicParentSale: true }),
      ...(q.staffStatus === "1" && canReadCatalogueAdmin(viewerRole, viewerStaffRoles)
        ? { staffNow: this.now() }
        : {}),
    });
    return { status: 200, body: { count } };
  }

  async getLotDetail(input: {
    lotId: string;
    viewer: CatalogViewerContext;
  }): Promise<CatalogHttpJson> {
    // Before the read: any close change published earlier than this is in what is read next.
    const asOf = this.now();
    const lot = await this.lotService.getById(input.lotId);
    if (!lot) {
      return { status: 404, body: { error: "Not found" } };
    }
    const withImages = await presentLotImages(this.mediaUrlResolver, lot, this.mediaAssetEnricher);
    const sale = lot.saleId ? await this.saleService.getByIdForPublicCatalog(lot.saleId) : null;
    const canPreview = viewerCanSeeNonPublicCatalog(
      input.viewer.role ?? undefined,
      input.viewer.staffRoles,
    );
    // A lot of a sale run on ATG carries its ATG state, so the page never has to guess it from the
    // sale: LAX holds no bids or price for it.
    const [tagged] = await this.lotService.withAtgState([withImages], sale);
    // Staff see the real buyer and price; everyone else sees an open result as "ended", and the
    // buyer and seller only when they are the reader's own.
    const [presented] = canPreview
      ? [tagged]
      : await this.lotService.presentForPublic(
          [tagged as typeof withImages],
          await this.viewerOf(input.viewer, lot),
        );
    if (!presented) return { status: 404, body: { error: "Not found" } };
    if (!canPreview && !isPublicCatalogueLot(presented, sale)) {
      return { status: 404, body: { error: "Not found" } };
    }
    // A withdrawn lot keeps its page but nothing about its sale: no price, history or actions.
    if (!canPreview && isWithdrawnLot(presented)) {
      return { status: 200, body: { data: presentCatalogueRowForPublic(presented) } };
    }
    const viewerRole = normalizeUserRoleOrClient(input.viewer.role);
    const staff = input.viewer.staffRoles;
    const deleteEligibility = roleHasCapability(viewerRole, "auction.manage", staff)
      ? await this.lotSoftDeleteService.getDeleteEligibility(input.lotId)
      : null;
    // Mask first, then price: a sealed lot's real price must not leak through its checkout figures.
    const masked = maskLotForPublicView(
      presented,
      input.viewer.role ?? undefined,
      input.viewer.staffRoles,
    );
    const live = computeLotCheckoutPricing(masked, sale);
    const sold = (await invoicedSalePricesOf(this.invoicedSalePrices, [masked])).get(masked.id);
    const checkoutPricing = sold ? checkoutPricingFromInvoicedSale(live, sold) : live;
    const visible = withSaleTimeZone({ ...masked, checkoutPricing }, sale);
    const storageTerms = await this.storageTermsOf(sale?.venueId ?? null, sale?.endTime ?? null);
    const bidding = buildLotDetailBiddingView({
      lot: visible,
      sale,
      checkoutTotal: checkoutPricing.totalMajor,
      now: this.now(),
      asOf,
      invoicedPremium: sold ? invoicedBuyersPremiumTerms(sold) : null,
    });
    return {
      status: 200,
      body: {
        data: {
          ...visible,
          ...bidding,
          storageTerms,
          ...(deleteEligibility ? { deleteEligibility } : {}),
        },
      },
    };
  }

  /**
   * The reader as a party to this lot: the person, and the accounts among those the lot names that
   * they are an active member of. Nobody when signed out; no read when the lot names no account,
   * or when the reader is its buyer in person.
   */
  private async viewerOf(viewer: CatalogViewerContext, lot: Lot): Promise<LotViewer> {
    if (!viewer.userId) return ANONYMOUS_LOT_VIEWER;
    const named = [
      lot.winnerId === viewer.userId ? undefined : lot.buyerLegalEntityId,
      lot.sellerLegalEntityId,
    ];
    return {
      userId: viewer.userId,
      accountIds: await this.memberAccountsAmong(named, viewer),
    };
  }

  /** The accounts among `accountIds` that the signed-in reader is an active member of. */
  private async memberAccountsAmong(
    accountIds: readonly (string | null | undefined)[],
    viewer: CatalogViewerContext,
  ): Promise<ReadonlySet<string>> {
    const userId = viewer.userId;
    const wanted = [...new Set(accountIds.filter((id): id is string => Boolean(id)))];
    if (!userId || wanted.length === 0) return new Set();
    const memberships = await Promise.all(
      wanted.map((id) => this.legalEntityRepository.findActiveMembership(userId, id)),
    );
    return new Set(wanted.filter((_, index) => memberships[index] != null));
  }

  /** The terms sentence for the place the lot waits at, as in force when its sale closes; a failed read leaves the page without it. */
  private async storageTermsOf(
    venueId: string | null,
    closesAt: Date | null,
  ): Promise<string | null> {
    if (!venueId) return null;
    try {
      return this.storageTerms
        ? await storageTermsTextForVenue(this.storageTerms, venueId, this.now(), closesAt)
        : null;
    } catch {
      return null;
    }
  }

  async listStorageTerms(): Promise<CatalogHttpJson> {
    return {
      status: 200,
      body: {
        data: this.storageTerms
          ? await listPlaceStorageTerms(this.db, this.storageTerms, this.now())
          : [],
      },
    };
  }

  async getWatchCount(input: { lotId: string }): Promise<CatalogHttpJson> {
    const result = await this.lotService.countWatchersForPublicApi(input.lotId);
    if (result.kind === "not_found") {
      return { status: 404, body: { error: "Not found" } };
    }
    return { status: 200, body: { data: { count: result.count } } };
  }

  async listMoreFromSeller(input: { lotId: string }): Promise<CatalogHttpJson> {
    const lot = await this.lotService.getById(input.lotId);
    if (!lot) return { status: 404, body: { error: "Not found" } };
    const sale = lot.saleId ? await this.saleService.getByIdForPublicCatalog(lot.saleId) : null;
    // Only a lot the public can read says anything about its seller's other lots.
    if (!isPublicCatalogueLot(lot, sale)) return { status: 404, body: { error: "Not found" } };
    const sellerId = lot.sellerLegalEntityId;
    if (!sellerId || isWithdrawnLot(lot)) return { status: 200, body: { data: [] } };

    const key = this.cachedCatalogueListService.buildKey("lots", { moreFromSeller: lot.id });
    const data = await this.cachedCatalogueListService.getOrLoad(key, async () => {
      // The seller is the server's choice, not the reader's: it goes in `serverPartyFilter`, and
      // `memberAccountIds` (the reader's own accounts) is left out, as for any anonymous read.
      const read = async (status: "active" | "scheduled", limit: number) =>
        (
          await this.lotService.listLotsForPublicApi(
            {
              status,
              sort: "endingAsc",
              limit: limit + 1,
              offset: 0,
              resolveImages: true,
            },
            undefined,
            undefined,
            undefined,
            { sellerLegalEntityId: sellerId },
          )
        ).data
          .filter((other) => other.id !== lot.id)
          .slice(0, limit);
      // Open lots first, then the ones still to open.
      const open = await read("active", MORE_FROM_SELLER_LIMIT);
      const upcoming =
        open.length < MORE_FROM_SELLER_LIMIT
          ? await read("scheduled", MORE_FROM_SELLER_LIMIT - open.length)
          : [];
      const rows = [...open, ...upcoming];
      const withPricing = await lotsWithCheckoutPricing(
        { saleService: this.saleService, invoicedSalePrices: this.invoicedSalePrices },
        rows,
      );
      // The rail's lots come from different sales, so each card says which. The lots are of public
      // sales, whose names are public.
      const sales = await this.saleService.findByIds([
        ...new Set(rows.flatMap((row) => (row.saleId ? [row.saleId] : []))),
      ]);
      const saleTitleById = new Map(sales.map((s) => [s.id, s.title]));
      // `mapLotToSummary` lists the fields it carries, and none names a seller.
      return withPricing.map((row) => ({
        ...mapLotToSummary(row),
        saleTitle: (row.saleId && saleTitleById.get(row.saleId)) || null,
      }));
    });
    return { status: 200, body: { data } };
  }

  async listLotDocuments(input: { lotId: string }): Promise<CatalogHttpJson> {
    const data = await listLotDocumentsPublic(
      this.db,
      this.objectStorage,
      this.mediaUrlResolver,
      input.lotId,
    );
    return { status: 200, body: { data } };
  }
}
