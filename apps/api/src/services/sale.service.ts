import type { SaleLotTally } from "@auction/domain";
import type {
  IPublicLotResultReader,
  ISaleChannelReader,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type { ILegalEntityRepository } from "@auction/persistence/interfaces";
import type { ILotRepository, ISaleRepository } from "@auction/persistence/interfaces";
import type { IInvoicedSalePriceReader, IRepositoryFactory } from "@auction/persistence/interfaces";
import type { IVenueRepository } from "@auction/persistence/interfaces";
import type { Lot, Sale, StaffRoles } from "@auction/types";
import type {
  CreateNestedLotForSaleInput,
  CreateSaleInput as ValidatorCreateSale,
} from "@auction/validators";
import type { Result } from "neverthrow";
import type { LotAttachedToSalePayload } from "../domain/lot-events.js";
import type { AuthzError, LotError } from "../lib/errors.js";
import type { presentSaleAdminImages } from "../lib/media-presenters.js";
import type { PlatformCatalogLegalEntityIdProvider } from "../lib/platform-catalog-legal-entity.js";
import type { ReadableLot } from "../lib/public-lot-parties.js";
import type { IDomainEventSink } from "./domain-event-sink.js";
import type { IImageCleanup } from "./interfaces/image-cleanup.js";
import type { ILotJobScheduler } from "./interfaces/job-scheduler.js";
import type { ILotLifecycleRecorder } from "./interfaces/lot-lifecycle-recorder.js";
import type { IMediaAssetEnricher } from "./interfaces/media-asset-enricher.js";
import type { IMediaUrlResolver } from "./interfaces/media-url-resolver.js";
import type { IQrCodeService } from "./interfaces/qr-code-service.js";
import type { ISalePublishService, SalePublishOptions } from "./interfaces/sale-publish.js";
import type { ISaleService, PublicCatalogueLot } from "./interfaces/sale-service.js";
import { createSale } from "./sale/sale-create.js";
import {
  addLotToSale,
  attachExistingLotToSale,
  detachLotFromSale,
} from "./sale/sale-lot-membership.js";
import { useSalePremiumForLots } from "./sale/sale-lot-premium.js";
import {
  findByIds,
  getById,
  getByIdForPublicCatalog,
  getByIdWithLots,
  getSaleDetailForCatalogAdmin,
  getSaleDetailForPublicApi,
  list,
  listLotsPage,
  listSaleLotsPageForPublicApi,
  listSalesForPublicApi,
} from "./sale/sale-read.js";
import type { LotBookingRemoval, SaleFollowReader, SaleServiceDeps } from "./sale/sale-types.js";
import { type UpdateSaleBody, updateDraftSale } from "./sale/sale-update-draft.js";

export type { SaleFollowReader } from "./sale/sale-types.js";

export type SaleServiceOptions = {
  saleRepo: ISaleRepository;
  lotRepo: ILotRepository;
  jobScheduler: ILotJobScheduler | null;
  resolvePlatformCatalogLegalEntityId: PlatformCatalogLegalEntityIdProvider;
  imageCleanup?: IImageCleanup;
  saleFollowReader?: SaleFollowReader | null;
  mediaUrlResolver?: IMediaUrlResolver;
  catalogueMediaUrlResolver?: IMediaUrlResolver;
  mediaAssetEnricher?: IMediaAssetEnricher;
  englishOnlyAuctions?: boolean;
  transactionRunner?: ITransactionRunner | null;
  domainEventSink?: IDomainEventSink | null;
  lotLifecycleRecording?: ILotLifecycleRecorder | null;
  legalEntityRepository?: ILegalEntityRepository | null;
  venueRepository?: IVenueRepository | null;
  enforceIndividualConnectOnPublish?: boolean;
  qrCodeService?: IQrCodeService | null;
  repoFactory?: IRepositoryFactory | null;
  saleChannelReader?: ISaleChannelReader | null;
  publicLotResults?: IPublicLotResultReader | null;
  invoicedSalePrices?: IInvoicedSalePriceReader | null;
  telephoneBookings?: LotBookingRemoval | null;
  salePublishService: ISalePublishService;
};

export class SaleService implements ISaleService {
  private readonly deps: SaleServiceDeps;
  private readonly publishService: ISalePublishService;

  constructor(opts: SaleServiceOptions) {
    this.deps = {
      saleRepo: opts.saleRepo,
      lotRepo: opts.lotRepo,
      jobScheduler: opts.jobScheduler,
      resolvePlatformCatalogLegalEntityId: opts.resolvePlatformCatalogLegalEntityId,
      imageCleanup: opts.imageCleanup,
      saleFollowReader: opts.saleFollowReader ?? null,
      mediaUrlResolver: opts.mediaUrlResolver,
      catalogueMediaUrlResolver: opts.catalogueMediaUrlResolver ?? opts.mediaUrlResolver,
      mediaAssetEnricher: opts.mediaAssetEnricher,
      englishOnlyAuctions: opts.englishOnlyAuctions ?? false,
      transactionRunner: opts.transactionRunner ?? null,
      domainEventSink: opts.domainEventSink ?? null,
      lotLifecycleRecording: opts.lotLifecycleRecording ?? null,
      legalEntityRepository: opts.legalEntityRepository ?? null,
      venueRepository: opts.venueRepository ?? null,
      enforceIndividualConnectOnPublish: opts.enforceIndividualConnectOnPublish ?? false,
      qrCodeService: opts.qrCodeService ?? null,
      repoFactory: opts.repoFactory ?? null,
      saleChannelReader: opts.saleChannelReader ?? null,
      publicLotResults: opts.publicLotResults ?? null,
      invoicedSalePrices: opts.invoicedSalePrices ?? null,
      telephoneBookings: opts.telephoneBookings ?? null,
    };
    this.publishService = opts.salePublishService;
  }

  async create(adminId: string, input: ValidatorCreateSale): Promise<Sale> {
    return createSale(this.deps, adminId, input);
  }

  async getByIdWithLots(id: string): Promise<{ sale: Sale; lots: Lot[] } | null> {
    return getByIdWithLots(this.deps, id);
  }

  async getSaleDetailForCatalogAdmin(saleId: string): Promise<{
    data: { sale: Awaited<ReturnType<typeof presentSaleAdminImages>>; lots: Lot[] };
  } | null> {
    return getSaleDetailForCatalogAdmin(this.deps, saleId);
  }

  async getSaleDetailForPublicApi(
    saleId: string,
    viewerUserId: string | undefined,
    viewer?: { role?: string | undefined; staffRoles?: StaffRoles | undefined },
  ): Promise<{
    data: {
      sale: Sale;
      lots: PublicCatalogueLot[];
      viewer: { isFollowing: boolean };
      openLotCount?: number;
      lotTally?: SaleLotTally;
    };
  } | null> {
    return getSaleDetailForPublicApi(this.deps, saleId, viewerUserId, viewer);
  }

  async listSalesForPublicApi(
    filter: Parameters<ISaleRepository["list"]>[0],
    viewer?: { role?: string | undefined; staffRoles?: StaffRoles | undefined },
  ): Promise<{ data: { sale: Sale; lots: ReadableLot[] }[] }> {
    return listSalesForPublicApi(this.deps, filter, viewer);
  }

  async listSaleLotsPageForPublicApi(
    saleId: string,
    opts: { limit: number; offset: number; sort?: "lot" | "priceAsc" | "priceDesc" | "endingAsc" },
    viewer?: { role?: string | undefined; staffRoles?: StaffRoles | undefined },
  ): Promise<{
    data: {
      items: PublicCatalogueLot[];
      total: number;
      limit: number;
      offset: number;
      sort: typeof opts.sort;
    };
  } | null> {
    return listSaleLotsPageForPublicApi(this.deps, saleId, opts, viewer);
  }

  async listLotsPage(
    saleId: string,
    opts: { limit: number; offset: number; sort?: "lot" | "priceAsc" | "priceDesc" | "endingAsc" },
  ): Promise<{ items: Lot[]; total: number } | null> {
    return listLotsPage(this.deps, saleId, opts);
  }

  async list(
    filter: Parameters<ISaleRepository["list"]>[0],
  ): Promise<{ sale: Sale; lots: Lot[] }[]> {
    return list(this.deps, filter);
  }

  async publish(
    userId: string,
    userRole: string,
    saleId: string,
    userStaffRoles?: StaffRoles | undefined,
    options?: SalePublishOptions,
  ): Promise<Result<{ sale: Sale; lots: Lot[] }, LotError | AuthzError>> {
    return this.publishService.publish(userId, userRole, saleId, userStaffRoles, options);
  }

  async unpublish(
    userId: string,
    userRole: string,
    saleId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<Sale, LotError | AuthzError>> {
    return this.publishService.unpublish(userId, userRole, saleId, userStaffRoles);
  }

  async cancel(
    userId: string,
    userRole: string,
    saleId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<Sale, LotError | AuthzError>> {
    return this.publishService.cancel(userId, userRole, saleId, userStaffRoles);
  }

  async addLot(
    userRole: string,
    saleId: string,
    row: CreateNestedLotForSaleInput,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<Lot, LotError | AuthzError>> {
    return addLotToSale(this.deps, userRole, saleId, row, userStaffRoles);
  }

  async attachExistingLot(
    userRole: string,
    saleId: string,
    lotId: string,
    userStaffRoles?: StaffRoles | undefined,
    attachVia: LotAttachedToSalePayload["via"] = "attach_endpoint",
  ): Promise<Result<Lot, LotError | AuthzError>> {
    return attachExistingLotToSale(this.deps, userRole, saleId, lotId, userStaffRoles, attachVia);
  }

  async detachLot(
    userRole: string,
    saleId: string,
    lotId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<void, LotError | AuthzError>> {
    return detachLotFromSale(this.deps, userRole, saleId, lotId, userStaffRoles);
  }

  useSalePremiumForLots(
    input: Parameters<ISaleService["useSalePremiumForLots"]>[0],
  ): ReturnType<ISaleService["useSalePremiumForLots"]> {
    return useSalePremiumForLots(this.deps, input);
  }

  async updateDraft(
    userRole: string,
    saleId: string,
    patch: UpdateSaleBody,
    userStaffRoles?: StaffRoles | undefined,
    actorUserId?: string | undefined,
  ): Promise<Result<Sale, LotError | AuthzError>> {
    return updateDraftSale(this.deps, userRole, saleId, patch, userStaffRoles, actorUserId);
  }

  async getById(id: string): Promise<Sale | null> {
    return getById(this.deps, id);
  }

  async getByIdForPublicCatalog(id: string): Promise<Sale | null> {
    return getByIdForPublicCatalog(this.deps, id);
  }

  async findByIds(ids: string[]): Promise<Sale[]> {
    return findByIds(this.deps, ids);
  }
}
