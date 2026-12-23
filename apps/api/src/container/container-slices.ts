import type { createDb } from "@auction/db";
import type {
  IAttentionFeedReader,
  IEmailObservabilityRepository,
  IEnquirableLotReader,
  IItemSubmissionRepository,
  IKycRepository,
  ILegalEntityNotificationRecipientReader,
  ILegalEntityRepository,
  INotificationPreferenceRepository,
  IPayoutRepository,
  IPendingInvitationsReader,
  IRepositoryFactory,
  IUiPreferenceRepository,
  IWebhookEventRepository,
  IXeroWebhookEventRepository,
} from "@auction/persistence/interfaces";
import type { Env } from "../env.js";
import type { AuctionsBidderProfileService } from "../services/auctions-sign-in/auctions-bidder-profile.service.js";
import type { IMyBuyerAgentAuthorisationsService } from "../services/buyer-agents/my-buyer-agent-authorisations.service.js";
import type {
  AdminEnquiryRouteServices,
  AdminIntegrationRouteServices,
  AdminRouteServices,
  AdminStaffSecurityRouteServices,
} from "../services/interfaces/admin-routes.js";
import type {
  AdminSatelliteJobQueuesRoutesContainer,
  AdminSatelliteMarketingEventsRoutesContainer,
  AdminSatelliteOnsiteEventsRoutesContainer,
} from "../services/interfaces/admin-routes/admin-route-container-slices.js";
import type { IAuthOAuthAccountReader } from "../services/interfaces/auth-oauth-account-reader.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import type { BiddingRouteServices } from "../services/interfaces/bidding-routes.js";
import type {
  IBidAuthorityQueryService,
  IBuyerAgentAuthorisationService,
} from "../services/interfaces/buyer-agent-authorisation-service.js";
import type { CatalogRouteServices } from "../services/interfaces/catalog-routes/index.js";
import type { ComplianceRouteServices } from "../services/interfaces/compliance-routes/index.js";
import type { FinanceRouteServices } from "../services/interfaces/finance-routes/index.js";
import type {
  IIdentityCredentialClient,
  IIdentityEmailChangeClient,
  IIdentityIssuerClient,
  IIdentityProfileClient,
  IIdentitySessionClient,
  IIdentitySubjectClient,
  IIdentityTwoFactorPolicyClient,
} from "../services/interfaces/identity-issuer-client.js";
import type { IdentityRouteServices } from "../services/interfaces/identity-routes.js";
import type { ILotLifecycleService, ILotReadService } from "../services/interfaces/lot-service.js";
import type { IMarketingEnquiryIntake } from "../services/interfaces/marketing-enquiry-service.js";
import type { IOAuthAttributionStore } from "../services/interfaces/oauth-attribution-store.js";
import type { IOrganisationBiddingLimitsService } from "../services/interfaces/organisation-bidding-limits-service.js";
import type { IPendingDeletionReader } from "../services/interfaces/pending-deletion-reader.js";
import type { PlatformCronRouteServices } from "../services/interfaces/platform-cron-routes/index.js";
import type { IPushSubscriptionRepository } from "../services/interfaces/push.js";
import type {
  ISaleLifecycleService,
  ISaleLotMembershipService,
  ISaleReadService,
  ISaleWriteService,
} from "../services/interfaces/sale-service.js";
import type {
  ISaleroomSessionReadService,
  SaleroomServicePort,
} from "../services/interfaces/saleroom-service.js";
import type { ISubjectUsageReader } from "../services/interfaces/subject-usage-reader.js";
import type { SubmissionRouteServices } from "../services/interfaces/submission-routes/index.js";
import type {
  ITelephoneBidBookingBuyerService,
  ITelephoneBidBookingQueryService,
  ITelephoneBidBookingStaffService,
  TelephoneBidBookingServicePort,
} from "../services/interfaces/telephone-bid-booking-service.js";
import type { UserRouteServices } from "../services/interfaces/user-routes.js";
import type {
  IUserSuspensionCacheInvalidator,
  IUserSuspensionChecker,
} from "../services/interfaces/user-suspension.js";
import type { InventoryMoveServices } from "../services/inventory/inventory-move-services.js";
import type { LaxAuctionsSignInService } from "../services/lax-auctions/lax-auctions-sign-in.service.js";
import type { EnquirerOrganisationsService } from "../services/marketing-enquiry/enquirer-organisations.service.js";
import type { IEnquiryDraftTokens } from "../services/marketing-enquiry/enquiry-draft-token.js";
import type { EnquiryInboundReplyService } from "../services/marketing-enquiry/enquiry-inbound-reply.service.js";
import type { IEnquirySubmission } from "../services/marketing-enquiry/enquiry-submission.service.js";
import type { SessionRevocationService } from "../services/session-revocation.service.js";
import type { SubjectExportService } from "../subject-export/subject-export.service.js";
import type { ContainerAdminServices } from "./create-admin-services.js";
import type { ContainerBiddingSaleroom } from "./create-bidding-saleroom.js";
import type { ContainerCatalogAdminReaders } from "./create-catalog-admin-readers.js";
import type { ContainerComplianceMedia } from "./create-compliance-media.js";
import type { ConsignmentReplyRuntime } from "./create-consignment-message-services.js";
import type { ContainerCronServices } from "./create-cron-services.js";
import type { ContainerDirectBankRefundServices } from "./create-direct-bank-refund-services.js";
import type { ContainerInfra } from "./create-infra.js";
import type { ContainerLotCatalogServices } from "./create-lot-catalog-services.js";
import type { ContainerLotLifecycle } from "./create-lot-lifecycle.js";
import type { ContainerOnsiteEventServices } from "./create-onsite-event-services.js";
import type { OrganisationAccessServices } from "./create-organisation-access-services.js";
import type { OrganisationBuyingServices } from "./create-organisation-buying-services.js";
import type { OrganisationHomeServices } from "./create-organisation-home-services.js";
import type { OrganisationMembershipServices } from "./create-organisation-membership-services.js";
import type { OrganisationSecurityServices } from "./create-organisation-security-services.js";
import type { OrganisationSellingServices } from "./create-organisation-selling-services.js";
import type { OrganisationTeamServices } from "./create-organisation-team-services.js";
import type { OrganisationWorkspaceServices } from "./create-organisation-workspace-services.js";
import type { ContainerPaymentsServices } from "./create-payments-services.js";
import type { ContainerPlatformServices } from "./create-platform-services.js";
import type { ContainerReofferServices } from "./create-reoffer-services.js";
import type { ContainerRepositories } from "./create-repositories.js";
import type { ContainerSaleRegistrationServices } from "./create-sale-registration-services.js";
import type { ContainerSellerProceedsServices } from "./create-seller-proceeds-services.js";
import type { ContainerUserMiscServices } from "./create-user-misc-services.js";
import type { ContainerUserNotificationComposition } from "./create-user-notification-composition.js";
import type { ContainerUserProfileServices } from "./create-user-profile-services.js";
import type { ContainerUserUtilityServices } from "./create-user-utility-services.js";

/** Segregated lot/sale ports for route-level ISP narrowing. */
export type LotReadPort = ILotReadService;
export type LotLifecyclePort = ILotReadService & ILotLifecycleService;
export type SaleReadPort = ISaleReadService;
export type SaleLookupPort = Pick<ISaleReadService, "findByIds">;
export type SaleLifecycleWritePort = ISaleWriteService & ISaleLifecycleService;
export type SaleLotMembershipPort = ISaleLotMembershipService;
export type SaleroomReadPort = ISaleroomSessionReadService;
export type { SaleroomServicePort, TelephoneBidBookingServicePort };
export type TelephoneBookingRoutePort = ITelephoneBidBookingBuyerService &
  ITelephoneBidBookingStaffService &
  ITelephoneBidBookingQueryService;

/** Runtime wiring owned by `createContainer()` (not a factory module). */
export type ContainerRootSlice = {
  env: Env;
  db: ReturnType<typeof createDb>;
  sessionRevocation: SessionRevocationService;
  vapidPublicKey: string | null;
  authenticator: IAuthenticator;
  /** For read-only portfolio routes: also admits a verified identity with no Bid profile yet. */
  portfolioReadAuthenticator: IAuthenticator;
  identityIssuer: IIdentityIssuerClient &
    IIdentitySubjectClient &
    IIdentityCredentialClient &
    IIdentitySessionClient &
    IIdentityEmailChangeClient &
    IIdentityProfileClient &
    IIdentityTwoFactorPolicyClient;
  oauthAttributionStore: IOAuthAttributionStore;
  authOAuthAccountReader: IAuthOAuthAccountReader;
  subjectUsageReader: ISubjectUsageReader;
  /** The queue behind a staff reply's hold, and what its worker runs. */
  consignmentReply: ConsignmentReplyRuntime;
};

/** Repository ports re-exposed on the flat container bag (internal repos stay in factories). */
export type ContainerExposedRepositoriesSlice = {
  repoFactory: IRepositoryFactory;
  webhookEventRepository: IWebhookEventRepository;
  itemSubmissionRepository: IItemSubmissionRepository;
  legalEntityRepository: ILegalEntityRepository;
  legalEntityNotificationRecipients: ILegalEntityNotificationRecipientReader;
  kycRepository: IKycRepository;
  pendingInvitationsReader: IPendingInvitationsReader;
  payoutRepository: IPayoutRepository;
  notificationPreferenceRepository: INotificationPreferenceRepository;
  uiPreferenceRepository: IUiPreferenceRepository;
  pushSubscriptionRepository: IPushSubscriptionRepository;
  emailObservabilityRepository: IEmailObservabilityRepository;
  attentionFeedReader: IAttentionFeedReader;
  xeroWebhookEventRepository: IXeroWebhookEventRepository;
};

/** Finance route application ports (statements, buyer HTTP, staff commands, cron ingress). */
export type ContainerFinanceSlice = {
  finance: FinanceRouteServices;
};

/** Platform maintenance cron ingress (lifecycle, hygiene). */
export type ContainerPlatformCronSlice = {
  platformCron: PlatformCronRouteServices;
};

/** Compliance route application ports (Veriff ingress, buyer SoF reads). */
export type ContainerComplianceSlice = {
  compliance: ComplianceRouteServices;
};

/** Catalog lifecycle HTTP route application ports (sale/lot commands). */
export type ContainerCatalogRoutesSlice = {
  catalogRoutes: CatalogRouteServices;
};

/** Item submission HTTP route application ports (seller/admin/documents). */
export type ContainerSubmissionRoutesServicesSlice = {
  submissionRoutes: SubmissionRouteServices;
};

/** Whether a person has asked to delete their account; read by the commitment guard. */
export type ContainerPendingDeletionSlice = {
  pendingDeletionReader: IPendingDeletionReader;
};

/** Platform suspension ports exposed under route-facing names. */
export type ContainerUserSuspensionExposureSlice = {
  userSuspensionChecker: IUserSuspensionChecker;
  userSuspensionCacheInvalidator: IUserSuspensionCacheInvalidator;
};

/** Domain-scoped slices aligned with container factory modules. */
export type ContainerInfraSlice = Pick<
  ContainerInfra,
  | "redis"
  | "rateLimitStore"
  | "emailService"
  | "objectStorage"
  | "stripeClientFactory"
  | "stripeWebhookVerifier"
  | "uploadValidationQueue"
  | "imageCleanupQueue"
  | "marketingSyncQueue"
  | "dataExportQueue"
  | "payoutStatementQueue"
  | "legalEntityArchiveQueue"
>;

export type ContainerRepositoriesSlice = ContainerRepositories;

export type ContainerPlatformSlice = Pick<
  ContainerPlatformServices,
  | "domainEventSink"
  | "transactionRunner"
  | "authAuditPublisher"
  | "notificationFactory"
  | "organizationOnboardingService"
  | "impersonationAuditService"
  | "impersonationSessionService"
  | "legalEntityAccessService"
  | "requireLegalEntityContext"
  | "artistRegistryService"
  | "memberManagementService"
  | "transactionalMailer"
  | "invitationLifecycleService"
  | "payoutService"
  | "payoutSellerService"
  | "payoutAdminService"
  | "payoutSettlementService"
  | "payoutMaintenanceService"
  | "stripeConnectService"
  | "payoutSender"
  | "organizationOnboardingFlowService"
  | "legalEntityLifecycleAdminService"
  | "paymentRefundReconcileService"
  | "uiPreferenceService"
  | "invoiceAddressingService"
  | "cachedCatalogueListService"
  | "notificationService"
  | "notificationDispatcher"
  | "notificationOutboxProcessor"
>;

export type ContainerLotLifecycleSlice = Pick<
  ContainerLotLifecycle,
  "lotLifecycleService" | "saleLifecycleService"
>;

export type ContainerComplianceMediaSlice = Pick<
  ContainerComplianceMedia,
  | "marketingEventService"
  | "clickIdStore"
  | "attributionStore"
  | "marketingAttributionEnabled"
  | "marketingConsentRecorder"
  | "kycService"
  | "amlService"
  | "sourceOfFundsService"
  | "adminSourceOfFundsQueryService"
  | "sourceOfFundsDocumentCollectionService"
  | "sourceOfFundsDocumentReviewService"
  | "exportService"
  | "mediaUrlResolver"
  | "mediaAssetEnricher"
  | "legalEntityDocumentAdminService"
  | "uploadService"
  | "lotDocumentService"
  | "saleDocumentService"
  | "submissionDocumentService"
>;

export type ContainerLotCatalogSlice = ContainerLotCatalogServices;

export type ContainerSaleRegistrationSlice = Pick<
  ContainerSaleRegistrationServices,
  "telephoneBidBookingService" | "paddleService" | "saleroomCheckInService" | "salePaddleEnsurer"
>;

export type ContainerLotSaleSlice = ContainerLotCatalogSlice & ContainerSaleRegistrationSlice;

export type ContainerOnsiteEventSlice = ContainerOnsiteEventServices;

export type ContainerCatalogAdminReadersSlice = ContainerCatalogAdminReaders;

export type ContainerCatalogSlice = ContainerLotCatalogSlice &
  ContainerSaleRegistrationSlice &
  ContainerOnsiteEventSlice &
  ContainerCatalogAdminReadersSlice;

export type ContainerPaymentsSlice = Pick<
  ContainerPaymentsServices,
  | "accountingProvider"
  | "xeroPayoutBillWriter"
  | "xeroPaymentRecorder"
  | "lotFulfilmentService"
  | "lotInvoiceInitiationService"
  | "xeroOAuthService"
  | "adminMetricsService"
>;

export type ContainerBiddingSaleroomSlice = ContainerBiddingSaleroom;

export type ContainerUserProfileSlice = ContainerUserProfileServices;

export type ContainerUserUtilitySlice = ContainerUserUtilityServices;

export type ContainerUserMiscSlice = ContainerUserMiscServices;

export type ContainerUserNotificationSlice = ContainerUserNotificationComposition;

export type ContainerAdminSlice = Pick<ContainerAdminServices, "admin">;

export type ContainerCronSlice = Pick<
  ContainerCronServices,
  | "accountDeletionEligibilityService"
  | "zohoArtworkNoticeService"
  | "zohoQcNoticeService"
  | "zohoPrintProductNoticeService"
>;

/** "Download my data" readers for LAX Bid. */
export type ContainerSubjectExportSlice = { subjectExportService: SubjectExportService };

/** LAX Auctions sign-in: the bidder details Identity may put in the platform's token. */
export type ContainerAuctionsBidderProfileSlice = {
  auctionsBidderProfile: Pick<AuctionsBidderProfileService, "read">;
};

/** LAX Auctions sign-in recording: Identity reports each token it issues. */
export type ContainerLaxAuctionsSignInSlice = {
  laxAuctionsSignIn: Pick<LaxAuctionsSignInService, "recordSignIn">;
};

/** Route-facing admin bag (mirrors `container.admin`). */
export type ContainerAdminRoutesSlice = {
  admin: AdminRouteServices &
    AdminStaffSecurityRouteServices &
    AdminIntegrationRouteServices &
    AdminEnquiryRouteServices;
};

/** Route-facing bidding bag (mirrors `container.bidding`). */
export type ContainerBiddingRoutesSlice = {
  bidding: BiddingRouteServices;
};

/** Route-facing platform identity bag (mirrors `container.identityRoutes`). */
export type ContainerIdentityRoutesSlice = {
  identityRoutes: IdentityRouteServices;
};

/** Buyer-agent authorisations and the bid panel's "Bidding as" answer (`container.buyerAgents`). */
export type ContainerBuyerAgentsSlice = {
  buyerAgents: {
    authorisations: IBuyerAgentAuthorisationService;
    bidAuthority: IBidAuthorityQueryService;
    /** A buyer agent's own authorisations, for their Home. */
    mine: IMyBuyerAgentAuthorisationsService;
    /** The organisation's bidding limits and what is in use under them. */
    limits: IOrganisationBiddingLimitsService;
  };
};

/** The welcome card and former members' bids (`container.organisationMembership`). */
export type ContainerOrganisationMembershipSlice = {
  organisationMembership: OrganisationMembershipServices;
};

/** The business figures on an organisation's Home (`container.organisationHome`). */
export type ContainerOrganisationHomeSlice = {
  organisationHome: OrganisationHomeServices;
};

/** Ask for access for the acting organisation (`organisationAccess`). */
export type ContainerOrganisationAccessSlice = {
  organisationAccess: OrganisationAccessServices;
};

/** Re-offering a defaulted lot to the next bidder: staff steps and both workspaces' answers. */
export type ContainerReofferSlice = {
  reoffer: ContainerReofferServices;
};

/** Bank refunds to the source account, with a second person approving (staff, finance). */
export type ContainerDirectBankRefundSlice = {
  directBankRefund: ContainerDirectBankRefundServices;
};

/** A sold lot's seller proceeds for staff, and recording a seller's signed agreement. */
export type ContainerSellerProceedsSlice = {
  sellerProceeds: ContainerSellerProceedsServices;
};

/** Staff seller-proceeds routes: platform staff and finance, with step-up for recording. */
export type ContainerSellerProceedsRoutesSlice = ContainerSellerProceedsSlice &
  Pick<Container, "userSuspensionChecker"> & {
    admin: Pick<Container["admin"], "stepUp">;
  };

/** The client workspace's selling modules for the acting account (`organisationSelling`). */
export type ContainerOrganisationSellingSlice = {
  organisationSelling: OrganisationSellingServices;
};

/** The client workspace's buying modules for the acting account (`organisationBuying`). */
export type ContainerOrganisationBuyingSlice = {
  organisationBuying: OrganisationBuyingServices;
};

/** Reads across the client workspace's modules for the acting account (`organisationWorkspace`). */
export type ContainerOrganisationWorkspaceSlice = {
  organisationWorkspace: OrganisationWorkspaceServices;
};

/** Invoice details and Activity for the acting organisation (`container.organisationTeam`). */
export type ContainerOrganisationTeamSlice = {
  organisationTeam: OrganisationTeamServices;
};

/** Security actions for the acting organisation (`container.organisationSecurity`). */
export type ContainerOrganisationSecuritySlice = {
  organisationSecurity: OrganisationSecurityServices;
};

/** Route-facing buyer user account bag (mirrors `container.userRoutes`). */
export type ContainerUserRouteServicesSlice = {
  userRoutes: UserRouteServices;
};

/** Composed root container slices (single source of truth for `Container`). */
export type ContainerComposedSlices = ContainerRootSlice &
  ContainerInfraSlice &
  ContainerExposedRepositoriesSlice &
  ContainerPlatformSlice &
  ContainerUserSuspensionExposureSlice &
  ContainerPendingDeletionSlice &
  ContainerLotLifecycleSlice &
  ContainerComplianceMediaSlice &
  ContainerCatalogSlice &
  ContainerPaymentsSlice &
  ContainerBiddingSaleroomSlice &
  ContainerUserProfileSlice &
  ContainerUserUtilitySlice &
  ContainerUserNotificationSlice &
  ContainerAdminSlice &
  ContainerCronSlice &
  ContainerInventoryMovesSlice &
  ContainerSubjectExportSlice &
  ContainerAuctionsBidderProfileSlice &
  ContainerLaxAuctionsSignInSlice &
  ContainerFinanceSlice &
  ContainerPlatformCronSlice &
  ContainerComplianceSlice &
  ContainerCatalogRoutesSlice &
  ContainerSubmissionRoutesServicesSlice &
  ContainerAdminRoutesSlice &
  ContainerBiddingRoutesSlice &
  ContainerIdentityRoutesSlice &
  ContainerBuyerAgentsSlice &
  ContainerOrganisationMembershipSlice &
  ContainerOrganisationHomeSlice &
  ContainerOrganisationBuyingSlice &
  ContainerOrganisationSellingSlice &
  ContainerReofferSlice &
  ContainerDirectBankRefundSlice &
  ContainerSellerProceedsSlice &
  ContainerOrganisationAccessSlice &
  ContainerOrganisationWorkspaceSlice &
  ContainerOrganisationTeamSlice &
  ContainerOrganisationSecuritySlice &
  ContainerMarketingEnquirySlice &
  ContainerUserRouteServicesSlice;

export type Container = ContainerComposedSlices;

/** Public sale catalogue HTTP handlers. */
export type ContainerSaleRoutesSlice = Pick<
  Container,
  | "userSuspensionChecker"
  | "kycService"
  | "requireSubmissionsLegalEntityContext"
  | "catalogRoutes"
  | "bidding"
> & {
  /** Staff sale delete and cancel need a recent sign-in. */
  admin: Pick<AdminStaffSecurityRouteServices, "stepUp">;
};

/** Sale read routes — public/admin catalogue detail only. */
export type ContainerSaleReadRoutesSlice = Pick<
  Container,
  "catalogRoutes" | "userSuspensionChecker"
>;

/** Sale lifecycle write routes — create, draft update, publish/unpublish/cancel. */
export type ContainerSaleLifecycleWriteRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "kycService" | "catalogRoutes"
>;

/** Sale lot membership routes — add/attach/detach lots and cancel lots on a sale. */
export type ContainerSaleLotMembershipRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "kycService" | "catalogRoutes"
>;

/** Sale follow routes — authenticated sale watchlist. */
export type ContainerSaleFollowRoutesSlice = Pick<Container, "catalogRoutes">;

/** Sale follow/registration routes — no lot/sale catalogue service ports. */
export type ContainerSaleAuxRoutesSlice = Pick<Container, "bidding">;

/** Minimal catalog + bidding route dependencies for lot HTTP handlers. */
export type ContainerLotRoutesSlice = Pick<Container, "bidding">;

/** Lot route wiring shared by `routes/lots/*` submodules. */
export type ContainerLotRouteDepsSlice = ContainerBiddingRoutesSlice &
  Pick<
    Container,
    | "env"
    | "redis"
    | "kycService"
    | "userSuspensionChecker"
    | "requireSubmissionsLegalEntityContext"
    | "catalogRoutes"
  > & {
    /** Staff lot delete and cancel need a recent sign-in. */
    admin: Pick<AdminStaffSecurityRouteServices, "stepUp">;
  };

/** Lot read routes — public catalogue/detail only. */
export type ContainerLotReadRoutesSlice = Pick<
  Container,
  "catalogRoutes" | "userSuspensionChecker" | "bidding"
>;

/** Payment HTTP routes (buyer + staff payment endpoints). */
export type ContainerPaymentHttpRoutesSlice = ContainerFinanceSlice &
  Pick<
    Container,
    | "userSuspensionChecker"
    | "legalEntityRepository"
    | "impersonationAuditService"
    | "impersonationSessionService"
    | "marketingConsentRecorder"
  > & {
    /** Staff refunds need a recent sign-in. */
    admin: Pick<AdminStaffSecurityRouteServices, "stepUp">;
  };

/** Standalone bid placement route (`routes/bids.ts`). */
export type ContainerBidRoutesSlice = Pick<
  Container,
  | "env"
  | "redis"
  | "bidding"
  | "userSuspensionChecker"
  | "kycService"
  | "requireSubmissionsLegalEntityContext"
>;

/** Public category listing. */
export type ContainerCategoryRoutesSlice = Pick<Container, "catalogRoutes">;

/** Press archive public reads. */
export type ContainerPressRoutesSlice = Pick<Container, "catalogRoutes" | "userSuspensionChecker">;

/** Guest/staff onsite event HTTP handlers. */
export type ContainerOnsiteEventRoutesSlice = Pick<
  Container,
  | "env"
  | "redis"
  | "onsiteEventPublicRsvpService"
  | "onsiteEventPassService"
  | "onsiteEventStaffCheckInService"
>;

/** Public contact form enquiries. */
export type ContainerMarketingEnquirySlice = {
  marketingEnquiryService: IMarketingEnquiryIntake;
  /** Draft tokens for uploading files before an enquiry is sent. */
  enquiryDraftTokens: IEnquiryDraftTokens;
  enquirySubmission: IEnquirySubmission;
  /** The lots a visitor may enquire about, for the contact page's About card. */
  enquirableLots: IEnquirableLotReader;
  enquirerOrganisations: EnquirerOrganisationsService;
  /** Sender replies from the Postmark inbound webhook; null while replies by email are off. */
  enquiryInboundReplies: EnquiryInboundReplyService | null;
};

/** Public contact enquiry HTTP handler. */
export type ContainerMarketingEnquiryRoutesSlice = Pick<
  Container,
  | "rateLimitStore"
  | "enquiryDraftTokens"
  | "enquirySubmission"
  | "enquirableLots"
  | "enquirerOrganisations"
  | "userSuspensionChecker"
>;

/** Newsletter signup. */
export type ContainerNewsletterRoutesSlice = Pick<Container, "newsletterSignupService">;

/** Email alerts: sign-up, confirm, stop, a client's switches and the publish box's count. */
export type ContainerAlertRoutesSlice = Pick<Container, "alertEngine" | "userSuspensionChecker">;

/** Email unsubscribe + preview. */
export type ContainerEmailRoutesSlice = Pick<
  Container,
  "env" | "userService" | "emailUnsubscribeService"
>;

/** LAX Bid's half of moving originals between lax.art and auction. */
export type ContainerInventoryMovesSlice = { inventoryMoves: InventoryMoveServices };

/** Machine-authenticated boundary LAX Shop calls to offer an original at auction. */
export type ContainerInternalInventoryRoutesSlice = Pick<Container, "inventoryMoves">;

/** Machine-authenticated Identity email enqueue boundary. */
export type ContainerInternalIdentityEmailRoutesSlice = Pick<Container, "emailService">;

/** Machine-authenticated Identity product-subject usage boundary. */
export type ContainerInternalIdentitySubjectUsageRoutesSlice = Pick<
  Container,
  "subjectUsageReader"
>;

/** The signed-in person's own staff tools, for either product's switcher. */
export type ContainerAdminMyStaffToolsRoutesSlice = {
  admin: {
    requestLifecycle: Pick<AdminRouteServices["requestLifecycle"], "isSuspended">;
    staffAccess: Pick<
      AdminStaffSecurityRouteServices["staffAccess"],
      "myTools" | "myFailedJobSources"
    >;
  };
};

/** Machine-authenticated Identity account-deletion eligibility boundary. */
export type ContainerInternalIdentityDeletionEligibilityRoutesSlice = Pick<
  Container,
  "accountDeletionEligibilityService"
>;

/** Machine-authenticated Identity LAX Auctions bidder-profile boundary. */
export type ContainerInternalIdentityAuctionsBidderProfileRoutesSlice = Pick<
  Container,
  "auctionsBidderProfile"
>;

/** Machine-authenticated Identity LAX Auctions sign-in recording boundary. */
export type ContainerInternalIdentityLaxAuctionsSignInRoutesSlice = Pick<
  Container,
  "laxAuctionsSignIn"
>;

/** Machine-authenticated Identity "download my data" boundary. */
export type ContainerInternalIdentitySubjectExportRoutesSlice = Pick<
  Container,
  "subjectExportService"
>;

/** Postmark delivery webhook. */
export type ContainerPostmarkWebhookRoutesSlice = Pick<Container, "env" | "postmarkWebhookService">;

/** Postmark inbound webhook: senders' replies to enquiry emails. */
export type ContainerPostmarkInboundRoutesSlice = Pick<Container, "env" | "enquiryInboundReplies">;

/** Zoho workflow notices for artwork Products, print runs and quality checks. */
export type ContainerZohoWebhookRoutesSlice = Pick<
  Container,
  "zohoArtworkNoticeService" | "zohoQcNoticeService" | "zohoPrintProductNoticeService"
>;

/** Aggregated third-party webhook routes (`routes/webhooks/index.ts`). */
export type ContainerInboundWebhookRoutesSlice = ContainerPostmarkWebhookRoutesSlice &
  ContainerPostmarkInboundRoutesSlice &
  ContainerZohoWebhookRoutesSlice;

/** Venue CRUD (staff). */
export type ContainerVenueRoutesSlice = Pick<Container, "catalogRoutes" | "userSuspensionChecker">;

/** Public QR redirect + scan enqueue. */
export type ContainerQrRoutesSlice = Pick<Container, "qrCodeService">;

/** Authenticated marketing click-id capture. */
export type ContainerMarketingRoutesSlice = Pick<
  Container,
  | "userSuspensionChecker"
  | "env"
  | "clickIdStore"
  | "attributionStore"
  | "oauthAttributionStore"
  | "authOAuthAccountReader"
  | "marketingEventService"
  | "marketingConsentRecorder"
>;

/** Super-admin BullMQ queue inspector/mutator. */
export type ContainerAdminQueuesRoutesSlice = Pick<Container, "env"> &
  AdminSatelliteJobQueuesRoutesContainer;

/** Admin marketing event replay/stats. */
export type ContainerAdminMarketingEventsRoutesSlice = Pick<Container, "env"> &
  AdminSatelliteMarketingEventsRoutesContainer;

/** Saleroom display pairing + snapshot (public). */
export type ContainerSaleroomDisplayRoutesSlice = Pick<Container, "bidding">;

/** User account routes (`routes/users/*`). */
export type ContainerUserAccountRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "env" | "userRoutes"
> & {
  identityIssuer: IIdentityCredentialClient;
};

/** Auth email/password flows. */
export type ContainerAuthRoutesSlice = Pick<
  Container,
  "env" | "redis" | "authenticator" | "userSuspensionChecker" | "identityRoutes"
> & {
  identityIssuer: IIdentityCredentialClient;
};

/** Buyer KYC session/status. */
export type ContainerKycRoutesSlice = ContainerComplianceSlice &
  Pick<Container, "userSuspensionChecker" | "marketingConsentRecorder">;

/** Organisation wizard + public subkind/requirements. */
export type ContainerOrganizationRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "orgModuleGate" | "identityRoutes"
>;

/** Per-entity onboarding steps (nested under organisations). */
export type ContainerOrganizationOnboardingRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "orgModuleGate" | "identityRoutes"
>;

/** Legal entity membership + invitations (buyer). */
export type ContainerLegalEntityRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "identityRoutes"
>;

/** Legal entity member admin (invite, roles, transfer). */
export type ContainerLegalEntityMemberRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "requireLegalEntityContext" | "identityRoutes" | "identityIssuer"
>;

/** Buyer-agent authorisations and the "Bidding as" answer for the acting legal entity. */
export type ContainerLegalEntityBuyerAgentRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "requireLegalEntityContext" | "buyerAgents"
>;

/** The welcome card and former members' bids, for the acting organisation. */
export type ContainerOrganisationMembershipRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "requireLegalEntityContext" | "organisationMembership"
>;

/** The business figures on the acting organisation's Home. */
export type ContainerOrganisationHomeRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "requireLegalEntityContext" | "organisationHome"
>;

/** Members ask for access; owners and admins decide. */
export type ContainerOrganisationAccessRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "requireLegalEntityContext" | "organisationAccess"
>;

/** Sold lots, payout lines, returned works and the agreement PDF for the acting account. */
export type ContainerOrganisationSellingRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "requireLegalEntityContext" | "organisationSelling"
>;

/** The offers to the acting account as a bidder, and the requests to it as a seller. */
export type ContainerReofferRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "requireLegalEntityContext" | "reoffer"
>;

/** Registrations, purchases, courier quotes and collection booking for the acting account. */
export type ContainerOrganisationBuyingRoutesSlice = Pick<
  Container,
  | "userSuspensionChecker"
  | "requireLegalEntityContext"
  | "organisationBuying"
  | "marketingConsentRecorder"
>;

/** Record search (and other cross-module reads) for the acting account. */
export type ContainerOrganisationWorkspaceRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "requireLegalEntityContext" | "organisationWorkspace"
>;

/** Invoice details and Activity for the acting organisation. */
export type ContainerOrganisationTeamRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "requireLegalEntityContext" | "organisationTeam"
>;

/** Two-step reminders for the acting organisation. */
export type ContainerOrganisationSecurityRoutesSlice = Pick<
  Container,
  "userSuspensionChecker" | "requireLegalEntityContext" | "organisationSecurity"
>;

/** Item submission seller + admin APIs. */
export type ContainerSubmissionRoutesSlice = Pick<
  Container,
  "submissionRoutes" | "userSuspensionChecker" | "requireSubmissionsLegalEntityContext"
>;

/** Submission document attach/list (staff shortcut). */
export type ContainerSubmissionDocumentRoutesSlice = Pick<
  Container,
  "submissionRoutes" | "userSuspensionChecker"
>;

/** Lot document attach/list. */
export type ContainerLotDocumentRoutesSlice = ContainerComplianceSlice &
  Pick<Container, "userSuspensionChecker">;

/** Sale document attach/list. */
export type ContainerSaleDocumentRoutesSlice = ContainerComplianceSlice &
  Pick<Container, "userSuspensionChecker">;

/** Presigned upload + local dev upload. */
export type ContainerUploadRoutesSlice = ContainerComplianceSlice &
  Pick<Container, "userSuspensionChecker">;

/** GDPR data export jobs. */
export type ContainerExportRoutesSlice = ContainerComplianceSlice &
  Pick<Container, "userSuspensionChecker">;

/** Artist registry + profile browse (public + staff). */
export type ContainerArtistRoutesSlice = Pick<Container, "userSuspensionChecker" | "catalogRoutes">;

/** A buyer's and a seller's own private sale deals. */
export type ContainerPrivateSaleDealRoutesSlice = ContainerFinanceSlice &
  Pick<Container, "userSuspensionChecker" | "marketingConsentRecorder">;

/** Seller payout list/preview (legal entity scoped). */
export type ContainerPayoutRoutesSlice = ContainerFinanceSlice &
  Pick<Container, "userSuspensionChecker" | "requireLegalEntityContext">;

/** Staff payout settlement/adjustment. */
export type ContainerAdminPayoutRoutesSlice = Pick<Container, "userSuspensionChecker"> & {
  admin: Pick<import("../services/interfaces/admin-routes.js").AdminRouteServices, "payouts"> &
    Pick<AdminStaffSecurityRouteServices, "stepUp" | "idempotencyStore">;
};

/** Seller payout statement download. */
export type ContainerPayoutStatementRoutesSlice = ContainerFinanceSlice &
  Pick<Container, "userSuspensionChecker">;

/** Stripe Connect onboarding (seller). */
export type ContainerStripeConnectRoutesSlice = ContainerFinanceSlice &
  Pick<Container, "userSuspensionChecker" | "requireLegalEntityContext">;

/** Stripe connect/transfers/payments webhooks. */
export type ContainerStripeWebhookRoutesSlice = ContainerFinanceSlice;

/** Veriff KYC + AML watchlist webhooks. */
export type ContainerVeriffWebhookRoutesSlice = ContainerComplianceSlice;

/** Xero invoice webhook ingest. */
export type ContainerXeroWebhookRoutesSlice = ContainerFinanceSlice;

/** Buyer telephone bid booking HTTP routes. */
export type ContainerBuyerTelephoneBookingRoutesSlice = Pick<
  Container,
  "bidding" | "userSuspensionChecker" | "kycService"
>;

/** Staff telephone bid booking HTTP routes (platform shell). */
export type ContainerAdminTelephoneBookingRoutesSlice = Pick<Container, "admin">;

/** @deprecated Use ContainerBuyerTelephoneBookingRoutesSlice or ContainerAdminTelephoneBookingRoutesSlice. */
export type ContainerTelephoneBookingRoutesSlice = ContainerBuyerTelephoneBookingRoutesSlice &
  ContainerAdminTelephoneBookingRoutesSlice;

/** Internal cron tick endpoints. */
export type ContainerInternalCronRoutesSlice = ContainerFinanceSlice &
  ContainerPlatformCronSlice &
  Pick<Container, "absenteeBidService">;

/** Admin onsite event CRUD + check-in. */
export type ContainerAdminOnsiteEventRoutesSlice = Pick<Container, "redis"> &
  AdminSatelliteOnsiteEventsRoutesContainer;

/** Top-level admin platform shell (request lifecycle + nested admin services). */
export type ContainerAdminPlatformRoutesSlice = ContainerAdminRoutesSlice &
  Pick<Container, "redis"> &
  ContainerAdminOnsiteEventRoutesSlice &
  ContainerAdminMarketingEventsRoutesSlice &
  ContainerAdminQueuesRoutesSlice &
  ContainerReofferSlice &
  ContainerDirectBankRefundSlice;

/** Password step-up middleware minimum deps. */
export type ContainerPasswordStepUpSlice = {
  identityIssuer: IIdentityCredentialClient;
};

/** Forgot-password side effects. */
export type ContainerForgotPasswordSlice = Pick<Container, "emailService" | "env"> & {
  identityIssuer: IIdentityIssuerClient & IIdentitySubjectClient & IIdentityCredentialClient;
};

/** Credential password setup. */
export type ContainerCredentialSetupSlice = {
  identityIssuer: IIdentityCredentialClient;
};

defineCompileTimeContainerSliceContract();

function defineCompileTimeContainerSliceContract(): void {
  const _assertComposed: Container = undefined as unknown as ContainerComposedSlices;
  void _assertComposed;
}
