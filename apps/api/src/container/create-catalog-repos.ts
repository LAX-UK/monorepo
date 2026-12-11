import type { Database } from "@auction/db";
import type {
  IAbsenteeBidRepository,
  IAntiShillingGuard,
  IArtistDeleteGuards,
  IArtistDeleteRepository,
  IArtistProfileAdminReader,
  IArtistProfileCommandRepository,
  IArtistProfileDirectoryReader,
  IArtistRegistryRepository,
  IArtistWatchlistRepository,
  IAtgLinkReader,
  IAtgSaleLinkWriter,
  IAtgSaleSettingsWriter,
  IAtgSaleroomLinkWriter,
  IAttentionFeedReader,
  IBidHomeSettings,
  IBidderPaddleReader,
  ICategoryRepository,
  IConditionReportRequestRepository,
  ICoverAnalysisReader,
  IDisplayPairingRepository,
  IInvoicedSalePriceReader,
  IItemSubmissionRepository,
  ILotDocumentRepository,
  ILotLifecycleSnapshotReader,
  ILotLifecycleSnapshotRepository,
  ILotLifecycleTimelineReader,
  IMediaAssetReader,
  IOnsiteEventCheckInLogRepository,
  IOnsiteEventClientReader,
  IOnsiteEventRepository,
  IOnsiteEventRsvpRepository,
  IPaddleRepository,
  IPageCoverRepository,
  IPlatformCatalogLegalEntityReader,
  IPublicLotResultReader,
  IQrCodeAnalyticsReader,
  IQrCodeRepository,
  IQrCodeScanPersister,
  IRepositoryFactory,
  ISaleAttentionSignalsReader,
  ISaleBiddersReader,
  ISaleCoverRepository,
  ISaleDocumentRepository,
  ISaleExpectedGuestsReader,
  ISaleFollowRepository,
  ISaleModeLookup,
  ISaleOverviewKpiTrendReader,
  ISaleRegistrationRepository,
  ISaleRepository,
  ISaleResultLotsReader,
  ISaleRevenueSnapshotReader,
  ISaleroomCheckInRepository,
  ISaleroomDisplaySessionRepository,
  ISaleroomDisplaySnapshotReader,
  ISaleroomLiveSessionCounter,
  ISaleroomOnBlockReader,
  ISaleroomPausedReader,
  ISaleroomRunningReader,
  ISaleroomSessionLookup,
  ISubmissionDocumentRepository,
  ITelephoneBidBookingRepository,
  IUploadObjectReader,
  IUploadPersistenceRepository,
  IVenueRepository,
  IWatchlistRepository,
} from "@auction/persistence/interfaces";
import { DrizzleRepositoryFactory } from "@auction/persistence/repositories";
import {
  DrizzleAbsenteeBidRepository,
  DrizzleAntiShillingRepository,
  DrizzleArtistRegistryRepository,
  DrizzleArtistWatchlistRepository,
  DrizzleAtgLinkReader,
  DrizzleAtgSaleLinkWriter,
  DrizzleAtgSaleSettingsWriter,
  DrizzleAtgSaleroomLinkWriter,
  DrizzleAttentionFeedReader,
  DrizzleBidHomeSettings,
  DrizzleBidInvoiceRepository,
  DrizzleBidderPaddleReader,
  DrizzleCategoryRepository,
  DrizzleConditionReportRequestRepository,
  DrizzleCoverAnalysisReader,
  DrizzleDisplayPairingRepository,
  DrizzleLotDocumentRepository,
  DrizzleLotLifecycleSnapshotRepository,
  DrizzleLotLifecycleTimelineReader,
  DrizzleMediaAssetReader,
  DrizzleOnsiteEventCheckInLogRepository,
  DrizzleOnsiteEventClientReader,
  DrizzleOnsiteEventRepository,
  DrizzleOnsiteEventRsvpRepository,
  DrizzlePaddleRepository,
  DrizzlePageCoverRepository,
  DrizzlePlatformCatalogLegalEntityReader,
  DrizzlePublicLotResultReader,
  DrizzleQrCodeAnalyticsReader,
  DrizzleQrCodeRepository,
  DrizzleQrCodeScanPersister,
  DrizzleSaleAttentionSignalsReader,
  DrizzleSaleBiddersReader,
  DrizzleSaleCoverRepository,
  DrizzleSaleDocumentRepository,
  DrizzleSaleExpectedGuestsReader,
  DrizzleSaleFollowRepository,
  DrizzleSaleModeLookup,
  DrizzleSaleOverviewKpiTrendReader,
  DrizzleSaleRegistrationRepository,
  DrizzleSaleResultLotsReader,
  DrizzleSaleRevenueSnapshotReader,
  DrizzleSaleroomCheckInRepository,
  DrizzleSaleroomDisplaySessionRepository,
  DrizzleSaleroomDisplaySnapshotReader,
  DrizzleSaleroomLiveSessionCounter,
  DrizzleSaleroomOnBlockReader,
  DrizzleSaleroomPausedReader,
  DrizzleSaleroomRunningReader,
  DrizzleSaleroomSessionLookup,
  DrizzleSubmissionDocumentRepository,
  DrizzleTelephoneBidBookingRepository,
  DrizzleUploadObjectReader,
  DrizzleUploadPersistenceRepository,
  DrizzleVenueRepository,
  DrizzleWatchlistRepository,
  createDrizzleArtistProfileRepository,
} from "@auction/persistence/repositories";

export type IArtistProfileRepository = IArtistProfileDirectoryReader &
  IArtistProfileAdminReader &
  IArtistProfileCommandRepository &
  IArtistDeleteGuards &
  IArtistDeleteRepository;

export type CatalogRepositories = {
  repoFactory: IRepositoryFactory;
  lotRepo: ReturnType<IRepositoryFactory["forConnection"]>["lot"];
  saleRepo: ISaleRepository;
  atgLinkReader: IAtgLinkReader;
  atgSaleSettingsWriter: IAtgSaleSettingsWriter;
  atgSaleLinkWriter: IAtgSaleLinkWriter;
  atgSaleroomLinkWriter: IAtgSaleroomLinkWriter;
  itemSubmissionRepository: IItemSubmissionRepository;
  saleRegistrationRepository: ISaleRegistrationRepository;
  conditionReportRequestRepository: IConditionReportRequestRepository;
  qrCodeRepository: IQrCodeRepository;
  categoryRepo: ICategoryRepository;
  venueRepo: IVenueRepository;
  watchlistRepo: IWatchlistRepository;
  artistWatchlistRepo: IArtistWatchlistRepository;
  antiShillingGuard: IAntiShillingGuard;
  saleroomSessionLookup: ISaleroomSessionLookup;
  lotLifecycleSnapshotRepository: ILotLifecycleSnapshotRepository;
  lotLifecycleSnapshotReader: ILotLifecycleSnapshotReader;
  lotLifecycleTimelineReader: ILotLifecycleTimelineReader;
  lotDocumentRepo: ILotDocumentRepository;
  saleDocumentRepo: ISaleDocumentRepository;
  submissionDocumentRepo: ISubmissionDocumentRepository;
  uploadPersistenceRepository: IUploadPersistenceRepository;
  uploadObjectReader: IUploadObjectReader;
  telephoneBidBookingRepo: ITelephoneBidBookingRepository;
  paddleRepo: IPaddleRepository;
  saleroomCheckInRepo: ISaleroomCheckInRepository;
  saleExpectedGuestsReader: ISaleExpectedGuestsReader;
  onsiteEventRepo: IOnsiteEventRepository;
  onsiteEventRsvpRepo: IOnsiteEventRsvpRepository;
  onsiteEventCheckInLogRepo: IOnsiteEventCheckInLogRepository;
  onsiteEventClientReader: IOnsiteEventClientReader;
  saleFollowRepo: ISaleFollowRepository;
  artistProfileRepo: IArtistProfileRepository;
  artistRegistryRepository: IArtistRegistryRepository;
  displayPairingRepository: IDisplayPairingRepository;
  saleModeLookup: ISaleModeLookup;
  attentionFeedReader: IAttentionFeedReader;
  saleAttentionSignalsReader: ISaleAttentionSignalsReader;
  saleOverviewKpiTrendReader: ISaleOverviewKpiTrendReader;
  saleRevenueSnapshotReader: ISaleRevenueSnapshotReader;
  saleroomDisplaySessionRepository: ISaleroomDisplaySessionRepository;
  saleBiddersReader: ISaleBiddersReader;
  saleResultLotsReader: ISaleResultLotsReader;
  publicLotResultReader: IPublicLotResultReader;
  bidderPaddleReader: IBidderPaddleReader;
  /** What sold lots' live invoices charged, for public prices and results. */
  invoicedSalePriceReader: IInvoicedSalePriceReader;
  saleroomDisplaySnapshotReader: ISaleroomDisplaySnapshotReader;
  qrCodeAnalyticsReader: IQrCodeAnalyticsReader;
  mediaAssetReader: IMediaAssetReader;
  coverAnalysisReader: ICoverAnalysisReader;
  saleCoverRepository: ISaleCoverRepository;
  /** Staff choices for the home page that belong to no sale. */
  bidHomeSettings: IBidHomeSettings;
  /** The cover pictures staff chose for the Bid content pages. */
  pageCoverRepository: IPageCoverRepository;
  qrCodeScanPersister: IQrCodeScanPersister;
  saleroomOnBlockReader: ISaleroomOnBlockReader;
  platformCatalogLegalEntityReader: IPlatformCatalogLegalEntityReader;
  saleroomLiveSessionCounter: ISaleroomLiveSessionCounter;
  saleroomPausedReader: ISaleroomPausedReader;
  saleroomRunningReader: ISaleroomRunningReader;
  absenteeBidRepository: IAbsenteeBidRepository;
};

export function createCatalogRepositories(db: Database): CatalogRepositories {
  const repoFactory: IRepositoryFactory = new DrizzleRepositoryFactory(db);
  const lotRepo = repoFactory.root.lot;
  const { sale: saleRepo, itemSubmission: itemSubmissionRepository } =
    repoFactory.forTransaction(db);
  const atgLinkReader = new DrizzleAtgLinkReader(db);
  const atgSaleSettingsWriter = new DrizzleAtgSaleSettingsWriter(db);
  const atgSaleLinkWriter = new DrizzleAtgSaleLinkWriter(db);
  const atgSaleroomLinkWriter = new DrizzleAtgSaleroomLinkWriter(db);
  const saleRegistrationRepository = new DrizzleSaleRegistrationRepository(db);
  const conditionReportRequestRepository = new DrizzleConditionReportRequestRepository(db);
  const qrCodeRepository = new DrizzleQrCodeRepository(db);
  const categoryRepo = new DrizzleCategoryRepository(db);
  const venueRepo = new DrizzleVenueRepository(db);
  const watchlistRepo = new DrizzleWatchlistRepository(db);
  const artistWatchlistRepo = new DrizzleArtistWatchlistRepository(db);
  const antiShillingGuard: IAntiShillingGuard = new DrizzleAntiShillingRepository(db);
  const saleroomSessionLookup = new DrizzleSaleroomSessionLookup(db);
  const lotLifecycleSnapshotRepository = new DrizzleLotLifecycleSnapshotRepository(db);
  const lotLifecycleSnapshotReader = lotLifecycleSnapshotRepository;
  const lotLifecycleTimelineReader = new DrizzleLotLifecycleTimelineReader(db);
  const lotDocumentRepo = new DrizzleLotDocumentRepository(db);
  const saleDocumentRepo = new DrizzleSaleDocumentRepository(db);
  const submissionDocumentRepo = new DrizzleSubmissionDocumentRepository(db);
  const uploadPersistenceRepository = new DrizzleUploadPersistenceRepository(db);
  const uploadObjectReader = new DrizzleUploadObjectReader(db);
  const telephoneBidBookingRepo = new DrizzleTelephoneBidBookingRepository(db);
  const paddleRepo = new DrizzlePaddleRepository(db);
  const saleroomCheckInRepo = new DrizzleSaleroomCheckInRepository(db);
  const saleExpectedGuestsReader = new DrizzleSaleExpectedGuestsReader(db);
  const onsiteEventRepo = new DrizzleOnsiteEventRepository(db);
  const onsiteEventRsvpRepo = new DrizzleOnsiteEventRsvpRepository(db);
  const onsiteEventCheckInLogRepo = new DrizzleOnsiteEventCheckInLogRepository(db);
  const onsiteEventClientReader = new DrizzleOnsiteEventClientReader(db);
  const saleFollowRepo = new DrizzleSaleFollowRepository(db);
  const artistProfileRepo = createDrizzleArtistProfileRepository(db);
  const artistRegistryRepository = new DrizzleArtistRegistryRepository(db);
  const displayPairingRepository = new DrizzleDisplayPairingRepository(db);
  const saleModeLookup = new DrizzleSaleModeLookup(db);
  const attentionFeedReader = new DrizzleAttentionFeedReader(db);
  const saleAttentionSignalsReader = new DrizzleSaleAttentionSignalsReader(db);
  const saleOverviewKpiTrendReader = new DrizzleSaleOverviewKpiTrendReader(db);
  const saleRevenueSnapshotReader = new DrizzleSaleRevenueSnapshotReader(db);
  const saleroomDisplaySessionRepository = new DrizzleSaleroomDisplaySessionRepository(db);
  const saleBiddersReader = new DrizzleSaleBiddersReader(db);
  const saleResultLotsReader = new DrizzleSaleResultLotsReader(db);
  const publicLotResultReader = new DrizzlePublicLotResultReader(db);
  const bidderPaddleReader = new DrizzleBidderPaddleReader(db);
  const invoicedSalePriceReader = new DrizzleBidInvoiceRepository(db);
  const saleroomDisplaySnapshotReader = new DrizzleSaleroomDisplaySnapshotReader(db);
  const qrCodeAnalyticsReader = new DrizzleQrCodeAnalyticsReader(db);
  const mediaAssetReader = new DrizzleMediaAssetReader(db);
  const coverAnalysisReader = new DrizzleCoverAnalysisReader(db);
  const saleCoverRepository = new DrizzleSaleCoverRepository(db);
  const bidHomeSettings = new DrizzleBidHomeSettings(db);
  const pageCoverRepository = new DrizzlePageCoverRepository(db);
  const qrCodeScanPersister = new DrizzleQrCodeScanPersister(db);
  const saleroomOnBlockReader = new DrizzleSaleroomOnBlockReader(db);
  const platformCatalogLegalEntityReader = new DrizzlePlatformCatalogLegalEntityReader(db);
  const saleroomLiveSessionCounter = new DrizzleSaleroomLiveSessionCounter(db);
  const saleroomPausedReader = new DrizzleSaleroomPausedReader(db);
  const saleroomRunningReader = new DrizzleSaleroomRunningReader(db);
  const absenteeBidRepository = new DrizzleAbsenteeBidRepository(db);

  return {
    repoFactory,
    lotRepo,
    saleRepo,
    atgLinkReader,
    atgSaleSettingsWriter,
    atgSaleLinkWriter,
    atgSaleroomLinkWriter,
    itemSubmissionRepository,
    saleRegistrationRepository,
    conditionReportRequestRepository,
    qrCodeRepository,
    categoryRepo,
    venueRepo,
    watchlistRepo,
    artistWatchlistRepo,
    antiShillingGuard,
    saleroomSessionLookup,
    lotLifecycleSnapshotRepository,
    lotLifecycleSnapshotReader,
    lotLifecycleTimelineReader,
    lotDocumentRepo,
    saleDocumentRepo,
    submissionDocumentRepo,
    uploadPersistenceRepository,
    uploadObjectReader,
    telephoneBidBookingRepo,
    paddleRepo,
    saleroomCheckInRepo,
    saleExpectedGuestsReader,
    onsiteEventRepo,
    onsiteEventRsvpRepo,
    onsiteEventCheckInLogRepo,
    onsiteEventClientReader,
    saleFollowRepo,
    artistProfileRepo,
    artistRegistryRepository,
    displayPairingRepository,
    saleModeLookup,
    attentionFeedReader,
    saleAttentionSignalsReader,
    saleOverviewKpiTrendReader,
    saleRevenueSnapshotReader,
    saleroomDisplaySessionRepository,
    saleBiddersReader,
    saleResultLotsReader,
    publicLotResultReader,
    bidderPaddleReader,
    invoicedSalePriceReader,
    saleroomDisplaySnapshotReader,
    qrCodeAnalyticsReader,
    mediaAssetReader,
    coverAnalysisReader,
    saleCoverRepository,
    bidHomeSettings,
    pageCoverRepository,
    qrCodeScanPersister,
    saleroomOnBlockReader,
    platformCatalogLegalEntityReader,
    saleroomLiveSessionCounter,
    saleroomPausedReader,
    saleroomRunningReader,
    absenteeBidRepository,
  };
}
