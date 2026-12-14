import type { Database } from "@auction/db";
import type { IEmailService } from "@auction/email";
import type {
  DbTransaction,
  ICrmRecordLinkRepository,
  IDomainEventDeliveryRepository,
  ILaxAuctionsUseRepository,
  INotificationWriteRepository,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type { IEnsurePersonalLegalEntityService } from "@auction/persistence/lib";
import type pino from "pino";
import type { WorkerEnv } from "../../env.js";
import type { AccountingRuntime } from "../../finance/accounting/accounting-runtime.js";
import type { CrmSyncService } from "../../integrations/crm/crm-sync-service.js";
import type { XeroLiveExecutorPorts } from "../../integrations/xero/xero-live-executor.js";
import type { ZohoListingWriteback } from "../../integrations/zoho/artwork/listing/zoho-listing-writeback.js";
import type { ZohoLocationWriteback } from "../../integrations/zoho/artwork/location/zoho-location-writeback.js";
import type { ZohoArtworkWritebackService } from "../../integrations/zoho/artwork/zoho-artwork-writeback-service.js";
import type { ZohoFulfilmentMirror } from "../../integrations/zoho/fulfilment/zoho-fulfilment-mirror.js";
import type { IAdminImpersonationNotifyReader } from "../../interfaces/admin-impersonation-notify.reader.js";
import type { IAdminReviewTaskProjectorRepository } from "../../interfaces/admin-review-task-projector.repository.js";
import type { IClearArtistBlocksRepository } from "../../interfaces/clear-artist-blocks.repository.js";
import type { ICollectionNoticeReader } from "../../interfaces/collection-notice.reader.js";
import type { IComplianceRecipientReader } from "../../interfaces/compliance-recipient.reader.js";
import type { IDomainEventProjectorReader } from "../../interfaces/domain-event-projector.reader.js";
import type { ILaxAuctionsMergeAccountReader } from "../../interfaces/lax-auctions-merge-account.reader.js";
import type { ILotNotifyReader } from "../../interfaces/lot-notify.reader.js";
import type { INotificationFanoutReader } from "../../interfaces/notification-fanout.reader.js";
import type { IPaymentRefundNotifyReader } from "../../interfaces/payment-refund-notify.reader.js";
import type { IPayoutTransferFailedNotifyReader } from "../../interfaces/payout-transfer-failed-notify.reader.js";
import type { IProjectorFailureRecorder } from "../../interfaces/projector-failure-recorder.js";
import type { IProjectorStateRepository } from "../../interfaces/projector-state.repository.js";
import type {
  ISourceOfFundsBuyerReader,
  ISourceOfFundsDocumentsTaskRepository,
  ISourceOfFundsSettlementReader,
} from "../../interfaces/source-of-funds-projector.repository.js";
import type {
  ISourceOfFundsDocumentReviewRepository,
  ISourceOfFundsReviewResolutionRepository,
} from "../../interfaces/source-of-funds-review-projector.repository.js";
import type { IStaffOpsRecipientReader } from "../../interfaces/staff-ops-recipient.reader.js";
import type { Db, ProjectorDbConnection } from "../../interfaces/worker-db.types.js";
import type { IZohoCampaignsOptOutLiftRepository } from "../../interfaces/zoho-campaigns-suppression.repository.js";
import type { ShopIdentityProjectionService } from "../../services/shop-identity-projection.service.js";

export type { Db, ProjectorDbConnection };

/** Where the `payout_send` projector hands a request to: one job for each `payout.send_requested`. */
export type PayoutSendFeed = {
  gate(): import("../../finance/payout-send-job.js").PayoutSendGate;
  enqueue(input: { payoutId: string; eventId: number }): Promise<void>;
};

export type ProjectorRunContext = {
  projectorStateRepo: IProjectorStateRepository;
  domainEventReader: IDomainEventProjectorReader;
  projectorFailureRecorder: IProjectorFailureRecorder;
  transactionRunner: ITransactionRunner;
  notificationWriteRepo: INotificationWriteRepository;
  adminReviewTaskProjectorRepo: IAdminReviewTaskProjectorRepository;
  notificationFanoutReader: INotificationFanoutReader;
  adminImpersonationNotifyReader: IAdminImpersonationNotifyReader;
  paymentRefundNotifyReader: IPaymentRefundNotifyReader;
  payoutTransferFailedNotifyReader: IPayoutTransferFailedNotifyReader;
  /** Hands payout send requests to the send queue; present where the worker can send payouts. */
  payoutSendFeed?: PayoutSendFeed | undefined;
  clearArtistBlocksRepo: IClearArtistBlocksRepository;
  zohoCampaignsOptOutLiftRepo: IZohoCampaignsOptOutLiftRepository;
  ensurePersonalLegalEntity: IEnsurePersonalLegalEntityService;
  sourceOfFundsSettlementReader: ISourceOfFundsSettlementReader;
  sourceOfFundsBuyerReader: ISourceOfFundsBuyerReader;
  sourceOfFundsDocumentsTaskRepo: ISourceOfFundsDocumentsTaskRepository;
  sourceOfFundsDocumentReviewRepo: ISourceOfFundsDocumentReviewRepository;
  sourceOfFundsReviewResolutionRepo: ISourceOfFundsReviewResolutionRepository;
  lotNotifyReader: ILotNotifyReader;
  /** Reads the visit behind a collection email; present where the emails are on. */
  collectionNoticeReader?: ICollectionNoticeReader | undefined;
  /** Who collection calendar invites come from. */
  collectionOrganizer?: { email: string; name: string } | undefined;
  log: pino.Logger;
  emailService?: IEmailService | undefined;
  supportContactEmail?: string | undefined;
  adminPayoutsUrl?: string | undefined;
  adminEmailAddress?: string | undefined;
  webOrigin?: string | undefined;
  /** LAX Admin's public address, for alerts about Shop orders; without it they carry no link. */
  laxAdminUrl?: string | undefined;
  staffOpsRecipientReader: IStaffOpsRecipientReader;
  complianceRecipientReader: IComplianceRecipientReader;
  syncXeroPayoutBill?: ((payoutId: string) => Promise<boolean>) | undefined;
  ensureLotInvoice?: ((lotId: string) => Promise<void>) | undefined;
  /** Records who hears about a newly published sale; present only while alerts are on. */
  bidAlerts?: import("./bid-alert-matching.types.js").BidAlertMatching | undefined;
  /** Stores the choose-by date when a consigned lot ends unsold. */
  unsoldChoiceDeadlines?: { record(lotId: string): Promise<void> } | undefined;
  /** Opens the staff work for a confirmed unsold-lot choice. */
  unsoldFollowUps?: { open(submissionId: string, lotId: string): Promise<void> } | undefined;
  xeroLiveExecutorPorts?: XeroLiveExecutorPorts | undefined;
  env?: WorkerEnv | undefined;
  db?: Database | undefined;
  deliveryRepo?: IDomainEventDeliveryRepository | undefined;
  crmRecordLinkRepo?: ICrmRecordLinkRepository | undefined;
  crmSyncService?: CrmSyncService | undefined;
  shopIdentityProjection?: ShopIdentityProjectionService | undefined;
  /** Bid's record of LAX Auctions use, on the transaction a projector event runs in. */
  laxAuctionsUseIn?:
    | ((tx: DbTransaction) => {
        use: ILaxAuctionsUseRepository;
        accounts: ILaxAuctionsMergeAccountReader;
      })
    | undefined;
  /** Records, in the artwork register, where a Bid lot's artwork is offered and when it sells. */
  artworkOfferLock?: import("../artwork-offer-lock.types.js").BidOfferLockApplier | undefined;
  /** Sends artwork register changes to Zoho Products; absent while the writeback mode is off. */
  zohoArtworkWriteback?: ZohoArtworkWritebackService | undefined;
  /** Keeps the LAX listing on Zoho Products in line; absent while the writeback mode is off. */
  zohoArtworkListing?: ZohoListingWriteback | undefined;
  /** Keeps the stock location (`LAX_Location`) on Zoho Products in line; absent while its mode is off. */
  zohoArtworkLocation?: ZohoLocationWriteback | undefined;
  /** Mirrors print groups to Zoho CRM; absent while the mirror mode is off. */
  zohoFulfilment?: ZohoFulfilmentMirror | undefined;
  /** Accounting projector and sender for Books; absent while Books is not configured. */
  accounting?: AccountingRuntime | undefined;
  /** Drops cached public sale and lot pages on lax.bid; absent while WEB_REVALIDATE_* is unset. */
  webPublicCache?: import("../web-public-cache.types.js").WebPublicCacheDeps | undefined;
};

export interface Projector {
  readonly name: string;
  isEnabled?(ctx: ProjectorRunContext): boolean;
  run(ctx: ProjectorRunContext): Promise<void>;
}
