import {
  ACCOUNTING_QUEUE_WRITE_ACCESS,
  ADMIN_DASHBOARD_ACCESS,
  ADMIN_HOME_METRICS_ACCESS,
  ADMIN_HOME_SUMMARY_ACCESS,
  AML_REVIEW_ACCESS,
  ARTISTS_ACCESS,
  ARTIST_REVIEW_ACCESS,
  ARTIST_WRITE_ACCESS,
  AUDIT_DOMAIN_EVENTS_ACCESS,
  BOOKS_CONNECTION_MANAGE_ACCESS,
  BUYER_DEFAULT_ACCESS,
  CATEGORIES_ACCESS,
  CATEGORIES_READ_ACCESS,
  CLIENT_ACTIVITY_ACCESS,
  CLIENT_BIDS_ACCESS,
  CLIENT_KYC_ACCESS,
  COLLECTIONS_PAGE_ACCESS,
  COLLECTIONS_READ_ACCESS,
  COLLECTION_STORAGE_ACCESS,
  COLLECTION_STORAGE_READ_ACCESS,
  CONDITION_REPORTS_ACCESS,
  CONDITION_REPORTS_READ_ACCESS,
  CONSIGNMENT_INBOX_READ_ACCESS,
  CONSIGNMENT_INBOX_REPLY_ACCESS,
  CONSIGNMENT_SAVED_REPLIES_MANAGE_ACCESS,
  type CapabilityRequirement,
  DATA_REQUESTS_MANAGE_ACCESS,
  DELIVERIES_ACCESS,
  DELIVERIES_READ_ACCESS,
  DELIVERY_REPLAY_ACCESS,
  DIRECT_BANK_REFUND_ACCESS,
  DIRECT_BANK_REFUND_READ_ACCESS,
  DISPUTE_ALLOCATION_WRITE_ACCESS,
  EMAIL_ADMIN_ACCESS,
  EMAIL_BLOCK_LIFT_ACCESS,
  EMAIL_DELIVERY_READ_ACCESS,
  EMAIL_OBSERVABILITY_ACCESS,
  ENQUIRIES_ACCESS,
  ENQUIRY_ASSIGN_ACCESS,
  ENQUIRY_REPLY_ACCESS,
  ENQUIRY_ROUTING_MANAGE_ACCESS,
  FAILED_JOBS_ANY_SOURCE_ACT_ACCESS,
  FAILED_JOBS_ANY_SOURCE_READ_ACCESS,
  FAILED_JOBS_READ_ACCESS,
  FAILED_JOBS_WRITE_ACCESS,
  INVITATIONS_ACCESS,
  LEGAL_ENTITY_BROWSE_ACCESS,
  LOTS_ACCESS,
  LOTS_READ_ACCESS,
  LOT_WORK_ACCESS,
  LOT_WORK_READ_ACCESS,
  MARKETING_EVENTS_REPLAY_ACCESS,
  MLRO_DECISION_ACCESS,
  ONBOARDING_QUEUES_ACCESS,
  PAGE_COVERS_ACCESS,
  PAGE_COVERS_READ_ACCESS,
  PAYMENT_MANUAL_REVIEW_WRITE_ACCESS,
  PLATFORM_ADMIN_ACCESS,
  PRIVATE_SALE_DEALS_MANAGE_ACCESS,
  PURCHASE_PROBLEMS_ACCESS,
  QR_CODES_ACCESS,
  QR_CODES_READ_ACCESS,
  REINVOICE_ACCESS,
  type RoleCapability,
  SALEROOM_ACCESS,
  SALES_ACCESS,
  SALES_READ_ACCESS,
  SELLER_AGREEMENT_RECORD_ACCESS,
  SELLER_PROCEEDS_READ_ACCESS,
  STAFF_ACCESS_REVIEW_ACCESS,
  STAFF_EMAIL_CHANGE_ACCESS,
  STAFF_ROLES_READ_ACCESS,
  SUBMISSIONS_ACCESS,
  SUBMISSIONS_READ_ACCESS,
  type StaffRoles,
  USERS_DIRECTORY_ACCESS,
  USER_MODERATION_ACCESS,
  type UserRole,
  VENUES_ACCESS,
  VENUES_READ_ACCESS,
  WITHDRAWAL_DECISION_ACCESS,
  canAccessFinanceAdminRoutes,
  canAccessPlatformAdminRoutes,
  normalizeUserRoleOrClient,
  roleHasCapability,
  userHasAccessTo,
} from "@auction/types";
import { createMiddleware } from "hono/factory";
import type { RoleSource } from "./role-source.js";
import { honoContextRoleSource } from "./role-source.js";

export function createRequireAccess(
  requirement: CapabilityRequirement,
  src: RoleSource = honoContextRoleSource,
) {
  return createMiddleware<{
    Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
  }>(async (c, next) => {
    const role = src.getRole(c) as UserRole;
    const staff = c.get("userStaffRoles");
    if (!userHasAccessTo(role, staff, requirement)) {
      return c.json({ error: "Forbidden" }, 403);
    }
    await next();
  });
}

export function createRequireCapability(
  capability: RoleCapability,
  src: RoleSource = honoContextRoleSource,
) {
  return createMiddleware<{
    Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
  }>(async (c, next) => {
    const role = src.getRole(c) as UserRole;
    const staff = c.get("userStaffRoles");
    if (!roleHasCapability(role, capability, staff)) {
      return c.json({ error: "Forbidden" }, 403);
    }
    await next();
  });
}

/**
 * Platform admin **shell** gate: excludes someone who holds only the finance role.
 * Not the same as `platform.admin.full` — use `requirePlatformAdminFull` for that.
 */
export const requirePlatformShell = createMiddleware<{
  Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
}>(async (c, next) => {
  const role = normalizeUserRoleOrClient(c.get("userRole"));
  const staff = c.get("userStaffRoles");
  if (!canAccessPlatformAdminRoutes(role, staff)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  await next();
});

/**
 * Admin shell gate: a staff session that reaches the platform shell or the finance shell.
 * Staff with no active roles reach neither. For per-person screens that the service narrows
 * further (for example saved list views) and that must work from both shells.
 */
export const requireAdminShell = createMiddleware<{
  Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
}>(async (c, next) => {
  const role = normalizeUserRoleOrClient(c.get("userRole"));
  const staff = c.get("userStaffRoles");
  if (!canAccessPlatformAdminRoutes(role, staff) && !canAccessFinanceAdminRoutes(role, staff)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  await next();
});

export const requireFinanceAccess = createRequireCapability("finance.read");
export const requireUserInvite = createRequireCapability("user.invite");
export const requireArtistRead = createRequireCapability("artist.read");
export const requireArtistReview = createRequireCapability("artist.review");
export const requireArtistMerge = createRequireCapability("artist.merge");
export const requireArtistDelete = createRequireCapability("artist.delete");
export const requirePayoutRead = createRequireCapability("payout.read");
export const requirePayoutProcess = createRequireCapability("payout.process");
export const requirePayoutReverse = createRequireCapability("payout.reverse");
export const requireAuditReadPii = createRequireCapability("audit.read_pii");
export const requireOperationsFulfilment = createRequireCapability("operations.fulfilment");
export const requireCatalogueWrite = createRequireCapability("catalogue.write");
export const requireSpecialistAppraise = createRequireCapability("specialist.appraise");
export const requireAuctionManage = createRequireCapability("auction.manage");

/** Rules shared with the admin web UI, so a button is shown exactly when the route will accept it. */
export const requireSalesAccess = createRequireAccess(SALES_ACCESS);
export const requireSalesRead = createRequireAccess(SALES_READ_ACCESS);
export const requireWithdrawalDecision = createRequireAccess(WITHDRAWAL_DECISION_ACCESS);
export const requireMarketingEventsReplay = createRequireAccess(MARKETING_EVENTS_REPLAY_ACCESS);
export const requireDeliveryReplay = createRequireAccess(DELIVERY_REPLAY_ACCESS);
/** The Enquiries list and records: general enquiries, private sale enquiries, or both. */
export const requireEnquiries = createRequireAccess(ENQUIRIES_ACCESS);
export const requirePurchaseProblems = createRequireAccess(PURCHASE_PROBLEMS_ACCESS);
export const requirePrivateSaleDealsManage = createRequireAccess(PRIVATE_SALE_DEALS_MANAGE_ACCESS);
export const requireEnquiryRoutingManage = createRequireAccess(ENQUIRY_ROUTING_MANAGE_ACCESS);
/** Work enquiries: assign them, and attach or discard held inbound mail. */
export const requireEnquiryWork = createRequireAccess(ENQUIRY_ASSIGN_ACCESS);
/** Answer an enquirer by email. The route also checks the enquiry with `canReplyToEnquiry`. */
export const requireEnquiryReply = createRequireAccess(ENQUIRY_REPLY_ACCESS);
export const requireDataRequestsManage = createRequireAccess(DATA_REQUESTS_MANAGE_ACCESS);
export const requireCollectionsRead = createRequireAccess(COLLECTIONS_READ_ACCESS);
/** The Deliveries list and panel: whoever can read Lot fulfilment (D5), not read-only staff. */
export const requireDeliveriesRead = createRequireAccess(DELIVERIES_READ_ACCESS);
/** Act on a delivery (decline it): Fulfilment and Administrators (D5). */
export const requireDeliveries = createRequireAccess(DELIVERIES_ACCESS);
/** The Collections page's list of places: everyone with a tab on it, Finance included. */
export const requireCollectionsPage = createRequireAccess(COLLECTIONS_PAGE_ACCESS);
export const requireCollectionStorageRead = createRequireAccess(COLLECTION_STORAGE_READ_ACCESS);
/** Storage terms and the charging switch: Finance and Administrators. */
export const requireCollectionStorage = createRequireAccess(COLLECTION_STORAGE_ACCESS);
export const requireFailedJobsRead = createRequireAccess(FAILED_JOBS_READ_ACCESS);
export const requireFailedJobsWrite = createRequireAccess(FAILED_JOBS_WRITE_ACCESS);
/** Opens the Failed jobs screen: reading at least one source. The service narrows it per source. */
export const requireFailedJobsAnySourceRead = createRequireAccess(
  FAILED_JOBS_ANY_SOURCE_READ_ACCESS,
);
/** Retrying or discarding on at least one source. The service checks each job's own source. */
export const requireFailedJobsAnySourceAct = createRequireAccess(FAILED_JOBS_ANY_SOURCE_ACT_ACCESS);
export const requirePaymentManualReviewWrite = createRequireAccess(
  PAYMENT_MANUAL_REVIEW_WRITE_ACCESS,
);

export const requireDisputeAllocationWrite = createRequireAccess(DISPUTE_ALLOCATION_WRITE_ACCESS);
/** Try a refused accounting document again (Finance › Accounting). */
export const requireAccountingQueueWrite = createRequireAccess(ACCOUNTING_QUEUE_WRITE_ACCESS);
/** Connect or disconnect either company's Zoho Books organisation (Finance › Integrations). */
export const requireBooksConnectionManage = createRequireAccess(BOOKS_CONNECTION_MANAGE_ACCESS);

export const requirePlatformAdminFull = createRequireAccess(PLATFORM_ADMIN_ACCESS);
/** A sold lot's seller proceeds: whoever can open the lot, and finance. */
export const requireSellerProceedsRead = createRequireAccess(SELLER_PROCEEDS_READ_ACCESS);
/** Record a seller's signed consignment agreement for a held sale. */
export const requireSellerAgreementRecord = createRequireAccess(SELLER_AGREEMENT_RECORD_ACCESS);
export const requireUsersDirectory = createRequireAccess(USERS_DIRECTORY_ACCESS);
export const requireUserModeration = createRequireAccess(USER_MODERATION_ACCESS);
export const requireStaffEmailChange = createRequireAccess(STAFF_EMAIL_CHANGE_ACCESS);
export const requireStaffRolesRead = createRequireAccess(STAFF_ROLES_READ_ACCESS);
export const requireStaffAccessReview = createRequireAccess(STAFF_ACCESS_REVIEW_ACCESS);
export const requireOnboardingQueues = createRequireAccess(ONBOARDING_QUEUES_ACCESS);
export const requireAdminDashboard = createRequireAccess(ADMIN_DASHBOARD_ACCESS);
/** The numbers behind Home: the home page's own rule. */
export const requireAdminHomeMetrics = createRequireAccess(ADMIN_HOME_METRICS_ACCESS);
/** The queues and today's timeline on Home: the home page's own rule. */
export const requireAdminHomeSummary = createRequireAccess(ADMIN_HOME_SUMMARY_ACCESS);
export const requireInvitationsAccess = createRequireAccess(INVITATIONS_ACCESS);
export const requireLegalEntityBrowse = createRequireAccess(LEGAL_ENTITY_BROWSE_ACCESS);
export const requireSubmissionsAccess = createRequireAccess(SUBMISSIONS_ACCESS);
export const requireQrCodesAccess = createRequireAccess(QR_CODES_ACCESS);
export const requireCategoriesAccess = createRequireAccess(CATEGORIES_ACCESS);
export const requireVenuesAccess = createRequireAccess(VENUES_ACCESS);
export const requireArtistsAccess = createRequireAccess(ARTISTS_ACCESS);
export const requireArtistWriteAccess = createRequireAccess(ARTIST_WRITE_ACCESS);
export const requireArtistReviewAccess = createRequireAccess(ARTIST_REVIEW_ACCESS);
export const requireLotsAccess = createRequireAccess(LOTS_ACCESS);
export const requireAuditDomainEvents = createRequireAccess(AUDIT_DOMAIN_EVENTS_ACCESS);
export const requireEmailAdmin = createRequireAccess(EMAIL_ADMIN_ACCESS);
export const requireEmailBlockLift = createRequireAccess(EMAIL_BLOCK_LIFT_ACCESS);
export const requireEmailDeliveryRead = createRequireAccess(EMAIL_DELIVERY_READ_ACCESS);
export const requireEmailObservability = createRequireAccess(EMAIL_OBSERVABILITY_ACCESS);
export const requireClientBids = createRequireAccess(CLIENT_BIDS_ACCESS);
export const requireClientKyc = createRequireAccess(CLIENT_KYC_ACCESS);
export const requireClientActivity = createRequireAccess(CLIENT_ACTIVITY_ACCESS);
/** AML / sanctions watchlist queue + first-line analyst triage; SoF list/triage. */
export const requireAmlReview = createRequireAccess(AML_REVIEW_ACCESS);
/** Binding MLRO decision (checker) on a flagged screening / SoF case. */
export const requireMlroDecision = createRequireAccess(MLRO_DECISION_ACCESS);

/** Condition report queue requirement shared with web navigation and actions. */
export const requireConditionReportsAccess = createRequireAccess(CONDITION_REPORTS_ACCESS);

/** Shared document/catalogue route requirement retained for non-condition-report routes. */
export const requireSpecialistCatalogueOrAuctionManage = createRequireAccess(LOT_WORK_ACCESS);

/** The live saleroom and its actions: `auction.manage` or `saleroom.operate`. */
export const requireSaleroomOperate = createRequireAccess(SALEROOM_ACCESS);

/**
 * Read rules for list and record pages: whoever may change the records, or anyone holding
 * `admin.read`. Mount them on GET routes only; every action keeps its write rule.
 */
export const requireLotsRead = createRequireAccess(LOTS_READ_ACCESS);
export const requireBuyerDefault = createRequireAccess(BUYER_DEFAULT_ACCESS);
/** Raise a new invoice after a credit note (finance write, as for releasing a credit note). */
export const requireReinvoice = createRequireAccess(REINVOICE_ACCESS);
/** Request, approve and record a bank refund (finance write); the second person is the rule's. */
export const requireDirectBankRefund = createRequireAccess(DIRECT_BANK_REFUND_ACCESS);
export const requireDirectBankRefundRead = createRequireAccess(DIRECT_BANK_REFUND_READ_ACCESS);
export const requireLotWorkRead = createRequireAccess(LOT_WORK_READ_ACCESS);
export const requireSubmissionsRead = createRequireAccess(SUBMISSIONS_READ_ACCESS);
export const requireConsignmentInboxRead = createRequireAccess(CONSIGNMENT_INBOX_READ_ACCESS);
export const requireConsignmentInboxReply = createRequireAccess(CONSIGNMENT_INBOX_REPLY_ACCESS);
export const requireSavedRepliesManage = createRequireAccess(
  CONSIGNMENT_SAVED_REPLIES_MANAGE_ACCESS,
);
export const requireCategoriesRead = createRequireAccess(CATEGORIES_READ_ACCESS);
/** The cover pictures of the Bid content pages: opened by catalogue editors and read-only staff. */
export const requirePageCoversRead = createRequireAccess(PAGE_COVERS_READ_ACCESS);
export const requirePageCoversWrite = createRequireAccess(PAGE_COVERS_ACCESS);
export const requireConditionReportsRead = createRequireAccess(CONDITION_REPORTS_READ_ACCESS);
export const requireQrCodesRead = createRequireAccess(QR_CODES_READ_ACCESS);

/** Reads (GET, HEAD) use `read`; every other method uses `write`. For path-wide guards. */
export function createRequireAccessByMethod(
  rules: { read: CapabilityRequirement; write: CapabilityRequirement },
  src: RoleSource = honoContextRoleSource,
) {
  const read = createRequireAccess(rules.read, src);
  const write = createRequireAccess(rules.write, src);
  return createMiddleware<{
    Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
  }>(async (c, next) => {
    const isRead = c.req.method === "GET" || c.req.method === "HEAD";
    return (isRead ? read : write)(c, next);
  });
}

export const requireVenuesAccessByMethod = createRequireAccessByMethod({
  read: VENUES_READ_ACCESS,
  write: VENUES_ACCESS,
});

/**
 * Staff-only money writes (mark paid, refund). A seller organisation's own finance role never
 * reaches these: only Bid staff holding `finance.platform.write`.
 */
export const requirePlatformFinanceWrite = createRequireCapability("finance.platform.write");
