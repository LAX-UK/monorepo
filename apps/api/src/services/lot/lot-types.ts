import type {
  IBidCeilingSettingsStore,
  IBidderPaddleReader,
  IPublicLotResultReader,
  ISaleChannelReader,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type { ILegalEntityNotificationRecipientReader } from "@auction/persistence/interfaces";
import type { ILegalEntityRepository } from "@auction/persistence/interfaces";
import type {
  IBidRepository,
  ILotRepository,
  ISaleRepository,
} from "@auction/persistence/interfaces";
import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import type { IWatchlistRepository } from "@auction/persistence/interfaces";
import type { Bid } from "@auction/types";
import type { BidderIdentityReader } from "../../lib/bidder-display-names.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { IImageCleanup } from "../interfaces/image-cleanup.js";
import type { ILotJobScheduler } from "../interfaces/job-scheduler.js";
import type { ILotLifecycleRecorder } from "../interfaces/lot-lifecycle-recorder.js";
import type { ILotNotificationCoordinator } from "../interfaces/lot-notifications.js";
import type { IMediaAssetEnricher } from "../interfaces/media-asset-enricher.js";
import type { IMediaUrlResolver } from "../interfaces/media-url-resolver.js";
import type { IQrCodeService } from "../interfaces/qr-code-service.js";
import type { ITelephoneBidBookingSaleroomBridge } from "../interfaces/telephone-bid-booking-service.js";
import type { LotCloseNotifier } from "./lot-close-change.js";

import { LOT_CANCELLABLE_STATUSES } from "@auction/domain";

export const CANCELLABLE = LOT_CANCELLABLE_STATUSES;

/** Fields that identify who bid or how; only staff and the bidder themselves ever see them. */
type BidIdentityField =
  | "bidderId"
  | "buyerLegalEntityId"
  | "telephoneBookingId"
  | "clerkUserId"
  | "placedByUserId";

export type LotBidPublicApiRow = Omit<Bid, BidIdentityField> &
  Partial<Pick<Bid, Exclude<BidIdentityField, "placedByUserId">>> & {
    bidderRef: string;
    paddleEnding: string | null;
    placedByUserId: string | null;
    /** The bidder's name; set only for a viewer allowed to see who bid. */
    bidderName?: string | null;
  };

export type ListBidsForPublicApiResult =
  | { kind: "not_found" }
  | { kind: "ok"; data: LotBidPublicApiRow[] };

/** Resolved deps record built once in LotService constructor (post-default coalescing). */
export type LotServiceDeps = {
  lotRepo: ILotRepository;
  saleRepo: ISaleRepository | null;
  bids: IBidRepository;
  watchlist: IWatchlistRepository;
  jobScheduler: ILotJobScheduler | null;
  lotNotifications: ILotNotificationCoordinator | null;
  /** Publishes a staff change to a lot's close to open pages; unset, nothing is published. */
  lotCloseNotifier?: LotCloseNotifier | null | undefined;
  imageCleanup: IImageCleanup | undefined;
  legalEntityNotificationRecipients: ILegalEntityNotificationRecipientReader | null;
  legalEntityRepository: ILegalEntityRepository | null;
  enforceIndividualConnectOnPublish: boolean;
  adminReviewTaskRepository:
    | import("@auction/persistence/interfaces").IAdminReviewTaskRepository
    | null;
  transactionRunner: ITransactionRunner | null;
  domainEventSink: IDomainEventSink | null;
  catalogueMediaUrlResolver: IMediaUrlResolver | undefined;
  mediaAssetEnricher: IMediaAssetEnricher | undefined;
  englishOnlyAuctions: boolean;
  lotLifecycleRecording: ILotLifecycleRecorder | null;
  qrCodeService: IQrCodeService | null;
  telephoneBidBookingService: ITelephoneBidBookingSaleroomBridge | null;
  repoFactory: IRepositoryFactory | null;
  /** Unset when not wired; prices are then not checked against the bid ceiling. */
  bidCeilings?:
    | Pick<IBidCeilingSettingsStore, "viewLot" | "viewSale" | "viewPlatform">
    | null
    | undefined;
  /** Unset when the ATG integration is not wired; ownership guards then never fire. */
  saleChannelReader?: ISaleChannelReader | null | undefined;
  /** Unset when not wired; public reads then show every ended lot as the lot row says. */
  publicLotResults?: IPublicLotResultReader | null | undefined;
  /** Unset when not wired; public bid reads then name no paddle. */
  bidderPaddles?: IBidderPaddleReader | null | undefined;
  /** Unset when not wired; staff bid reads then carry no bidder name. */
  bidderIdentities?: BidderIdentityReader | null | undefined;
};
