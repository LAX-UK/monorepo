import type { SaleroomOnBlockPolicy } from "@auction/bidding-runtime";
import { majorGbpToPence } from "@auction/domain";
import type { ISaleExpectedGuestsReader } from "@auction/persistence/interfaces";
import type {
  IBidRepository,
  IStaffRoleAssignmentReader,
  IUserRepository,
} from "@auction/persistence/interfaces";
import type { IAdminDomainEventReader } from "@auction/persistence/interfaces";
import type { IAdminFinanceIssueSnapshotReader } from "@auction/persistence/interfaces";
import type { IAdminManualReviewPaymentEnrichmentReader } from "@auction/persistence/interfaces";
import type { IAdminManualReviewPaymentReader } from "@auction/persistence/interfaces";
import type { IAdminReviewTaskReader } from "@auction/persistence/interfaces";
import type {
  IAdminSaleLiveProgressReader,
  IAdminSaleReadinessReader,
} from "@auction/persistence/interfaces";
import type { IAdminWorkItemsReader } from "@auction/persistence/interfaces";
import type { IAttentionFeedReader } from "@auction/persistence/interfaces";
import type {
  IEmailBlockRepository,
  IEmailObservabilityRepository,
  IPersonEmailDeliveryReader,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type { EmailAddressReactivationProducer } from "@auction/queues";
import type { Redis } from "ioredis";
import { gbpAmountToPence } from "../../lib/decimal-money.js";
import type { AdminMetricsService } from "../admin-metrics.service.js";
import type { AdminSaleOperationsSnapshotService } from "../admin-sale-operations-snapshot.service.js";
import type { BidService } from "../bid.service.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { ImpersonationAuditService } from "../impersonation-audit.service.js";
import type { AdminOperationsRouteServices } from "../interfaces/admin-routes/admin-operations-routes.js";
import type { IDisplayOverlayService } from "../interfaces/display-overlay-service.js";
import type { IDisplayPairingService } from "../interfaces/display-pairing-service.js";
import type { IItemSubmissionAdminApi } from "../interfaces/item-submission-apis.js";
import type { IMediaUrlResolver } from "../interfaces/media-url-resolver.js";
import type { SaleroomServicePort } from "../interfaces/saleroom-service.js";
import type {
  ITelephoneBidBookingBidPolicy,
  TelephoneBidBookingServicePort,
} from "../interfaces/telephone-bid-booking-service.js";
import type { IUserSuspensionChecker } from "../interfaces/user-suspension.js";
import type { PaddleService } from "../paddle.service.js";
import type { SaleroomCheckInService } from "../saleroom-check-in.service.js";
import { AdminAuditLogService } from "./admin-audit-log.service.js";
import { AdminDomainEventQueryService } from "./admin-domain-event-query.service.js";
import { AdminEmailApplicationService } from "./admin-email-application.service.js";
import { AdminFinanceIssueSnapshotQueryService } from "./admin-finance-issue-snapshot-query.service.js";
import { AdminManualReviewPaymentQueryService } from "./admin-manual-review-payment-query.service.js";
import { AdminOpsReadApplicationService } from "./admin-ops-read-application.service.js";
import { AdminRequestLifecycleApplicationService } from "./admin-request-lifecycle-application.service.js";
import { AdminReviewTaskQueryService } from "./admin-review-task-query.service.js";
import { AdminSaleReadinessService } from "./admin-sale-readiness.service.js";
import { AdminTelephoneBookingApplicationService } from "./admin-telephone-booking-application.service.js";
import { AdminWorkItemsService } from "./admin-work-items.service.js";
import {
  createAdminSaleroomRouteServices,
  paddleServiceAsClerkOperations,
} from "./create-admin-saleroom-route-services.js";
import { NoAlertSubscriptionReader } from "./email-delivery/alert-subscription-reader.js";
import { LiftEmailBlockService } from "./email-delivery/lift-email-block.service.js";
import { PersonEmailDeliveryService } from "./email-delivery/person-email-delivery.service.js";
import { SaleroomAccessClerkEligibility } from "./telephone-clerk-eligibility.js";

export type CreateAdminOperationsServicesInput = {
  impersonationAuditService: ImpersonationAuditService;
  userSuspensionChecker: IUserSuspensionChecker;
  adminMetricsService: AdminMetricsService;
  attentionFeedReader: IAttentionFeedReader;
  itemSubmissionAdminApi: IItemSubmissionAdminApi;
  emailObservabilityRepository: IEmailObservabilityRepository;
  personEmailDeliveryReader: IPersonEmailDeliveryReader;
  emailBlockRepository: IEmailBlockRepository;
  emailReactivation: EmailAddressReactivationProducer;
  transactionRunner: ITransactionRunner;
  domainEventSink: IDomainEventSink;
  displayPairingService: IDisplayPairingService;
  displayOverlayService: IDisplayOverlayService;
  saleroomService: SaleroomServicePort;
  adminSaleOperationsSnapshotService: AdminSaleOperationsSnapshotService;
  saleroomCheckInService: SaleroomCheckInService;
  saleExpectedGuestsReader: ISaleExpectedGuestsReader;
  bidService: BidService;
  saleroomOnBlockPolicy: SaleroomOnBlockPolicy;
  paddleService: PaddleService;
  telephoneBidBookingService: TelephoneBidBookingServicePort;
  userRepository: IUserRepository;
  staffRoleReader: Pick<IStaffRoleAssignmentReader, "listActiveRoles">;
  redis: Redis;
  findLotById: (lotId: string) => Promise<{ id: string; saleId: string } | null>;
  adminDomainEventReader: IAdminDomainEventReader;
  adminFinanceIssueSnapshotReader: IAdminFinanceIssueSnapshotReader;
  adminManualReviewPaymentReader: IAdminManualReviewPaymentReader;
  adminManualReviewPaymentEnrichmentReader: IAdminManualReviewPaymentEnrichmentReader;
  adminReviewTaskReader: IAdminReviewTaskReader;
  adminWorkItemsReader: IAdminWorkItemsReader;
  adminSaleReadinessReader: IAdminSaleReadinessReader;
  adminSaleLiveProgressReader: IAdminSaleLiveProgressReader;
  /** Turns a stored cover key into a URL a browser can load. */
  mediaUrlResolver: Pick<IMediaUrlResolver, "resolve" | "resolveMany">;
  bidRepo: IBidRepository;
  /** The most one online payment takes, in pounds; manual-review rows above it say so. */
  onlineLimitMajor?: number;
};

export type AdminOperationsServicesWithDomainEvents = AdminOperationsRouteServices & {
  domainEventsService: AdminDomainEventQueryService;
};

export function createAdminOperationsServices(
  input: CreateAdminOperationsServicesInput,
): AdminOperationsServicesWithDomainEvents {
  const domainEvents = new AdminDomainEventQueryService(input.adminDomainEventReader);
  const saleroomRoutes = createAdminSaleroomRouteServices({
    displayPairingService: input.displayPairingService,
    displayOverlayService: input.displayOverlayService,
    saleroomService: input.saleroomService,
    adminSaleOperationsSnapshotService: input.adminSaleOperationsSnapshotService,
    saleroomCheckInService: input.saleroomCheckInService,
    saleExpectedGuestsReader: input.saleExpectedGuestsReader,
    bidPlacer: input.bidService,
    saleroomOnBlockPolicy: input.saleroomOnBlockPolicy,
    paddleClerk: paddleServiceAsClerkOperations(input.paddleService),
    telephoneBidBookingService: input.telephoneBidBookingService as ITelephoneBidBookingBidPolicy,
    adminMetricsService: input.adminMetricsService,
    bidRepo: input.bidRepo,
    redis: input.redis,
    findLotById: input.findLotById,
    domainEventSink: input.domainEventSink,
  });

  const manualReviewPayments = new AdminManualReviewPaymentQueryService(
    input.adminManualReviewPaymentReader,
    input.adminManualReviewPaymentEnrichmentReader,
    (amount) =>
      input.onlineLimitMajor !== undefined &&
      gbpAmountToPence(amount) > majorGbpToPence(input.onlineLimitMajor),
  );

  return {
    domainEventsService: domainEvents,
    requestLifecycle: new AdminRequestLifecycleApplicationService(
      input.impersonationAuditService,
      input.userSuspensionChecker,
    ),
    ops: new AdminOpsReadApplicationService(
      input.adminMetricsService,
      input.attentionFeedReader,
      input.itemSubmissionAdminApi,
    ),
    domainEvents,
    auditLog: new AdminAuditLogService(input.adminDomainEventReader),
    financeIssueSnapshot: new AdminFinanceIssueSnapshotQueryService(
      input.adminFinanceIssueSnapshotReader,
    ),
    manualReviewPayments,
    reviewTasks: new AdminReviewTaskQueryService(input.adminReviewTaskReader),
    workItems: new AdminWorkItemsService(
      input.adminWorkItemsReader,
      undefined,
      manualReviewPayments,
    ),
    saleReadiness: new AdminSaleReadinessService(input.adminSaleReadinessReader, {
      liveProgress: input.adminSaleLiveProgressReader,
      media: input.mediaUrlResolver,
    }),
    email: new AdminEmailApplicationService(input.emailObservabilityRepository),
    emailDelivery: new PersonEmailDeliveryService(
      input.personEmailDeliveryReader,
      new NoAlertSubscriptionReader(),
    ),
    emailBlockLift: new LiftEmailBlockService({
      blocks: input.emailBlockRepository,
      transactionRunner: input.transactionRunner,
      events: input.domainEventSink,
      reactivation: input.emailReactivation,
    }),
    telephoneBookings: new AdminTelephoneBookingApplicationService(
      input.telephoneBidBookingService,
      input.telephoneBidBookingService,
      new SaleroomAccessClerkEligibility(input.userRepository, input.staffRoleReader),
    ),
    ...saleroomRoutes,
  };
}
