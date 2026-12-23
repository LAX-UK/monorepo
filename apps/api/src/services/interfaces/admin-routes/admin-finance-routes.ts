import type {
  FinanceIssueSnapshot,
  StripeConnectRequirementEntityRow,
} from "@auction/persistence/interfaces";
import type { ListPaymentsAdminTableFilter } from "@auction/persistence/interfaces";
import type { StaffRoles } from "@auction/types";
import type { Result } from "neverthrow";
import type { AuthzError, PaymentProviderError } from "../../../lib/errors.js";
import type { AdminNavCounts } from "../../admin/admin-nav-counts.service.js";
import type {
  RefundDeliveryInput,
  RefundDeliveryOutcome,
} from "../../payment-group/payment-group-delivery-refund.service.js";
import type { RecordBankTransferInput } from "../../payment/payment-bank-transfer-ops.js";
import type { IAccountingQueueService } from "../accounting-queue.js";
import type { AdminKpiPeriodDays, AdminKpiTrendBundle } from "../admin-kpi-trend.js";
import type { IStripeConnectService } from "../stripe-connect.js";

export interface IAdminPaymentsApplicationService {
  /**
   * Refunds the courier part of a combined payment on its own, attributed to the quote so no
   * seller's payout is clawed back. Finance only; the reason is kept on the audit event.
   */
  refundGroupDelivery(
    input: RefundDeliveryInput,
  ): Promise<Result<RefundDeliveryOutcome, AuthzError | PaymentProviderError>>;
  /** Finance closes an unapplied-money task by hand, with a reason kept on the record. */
  markUnappliedMoneyHandled(
    adminUserId: string,
    userRole: string,
    dedupeKey: string,
    userStaffRoles: StaffRoles | undefined,
    reason: string,
  ): Promise<Result<void, AuthzError>>;
  releaseManualReviewForCapture(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<void, AuthzError>>;
  recordBankTransferReceived(
    actor: { userId: string; role: string; staffRoles?: StaffRoles | undefined },
    paymentId: string,
    input: RecordBankTransferInput,
  ): Promise<Result<void, AuthzError | PaymentProviderError>>;
  reinstateBlockedCapture(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<void, AuthzError>>;
  refundBlockedCapture(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles: StaffRoles | undefined,
    reason?: string,
  ): Promise<Result<void, AuthzError>>;
  refundManualReviewPayment(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
    /** Why the buyer is being refunded; recorded on the refund's audit event. */
    reason?: string,
  ): Promise<Result<void, AuthzError>>;
  syncPaymentFromXeroAsAdmin(
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<{ ok: boolean; error?: string }, AuthzError>>;
  listPage(
    filter: ListPaymentsAdminTableFilter,
  ): Promise<import("../../admin/admin-payment-list-query.service.js").AdminPaymentListPage>;
}

export interface IAdminStripeConnectApplicationService {
  readonly webOrigin: string | undefined;
  /** Records who asked, then syncs. The staff member is the first argument. */
  syncAccountFromStripe(
    actorUserId: string,
    ...args: Parameters<IStripeConnectService["syncAccountFromStripe"]>
  ): ReturnType<IStripeConnectService["syncAccountFromStripe"]>;
  /** Records who asked (never the URL), then mints the link. The staff member is the first argument. */
  createOnboardingLink(
    actorUserId: string,
    ...args: Parameters<IStripeConnectService["createOnboardingLink"]>
  ): ReturnType<IStripeConnectService["createOnboardingLink"]>;
}

export type XeroConnectionHealth = "healthy" | "degraded" | "disconnected";

/**
 * Why a status reads as not connected when a connection row exists: `reconnect_required` means
 * the saved tokens can no longer be opened, so Xero must be connected again.
 */
export type XeroStatusReason = "reconnect_required";

export type XeroStatusPayload = {
  connected: boolean;
  reason: XeroStatusReason | null;
  tenantId: string | null;
  tenantName: string | null;
  expiresAt: string | null;
  oauthConfigured: boolean;
  connectedAt: string | null;
  updatedAt: string | null;
  connectedBy: { id: string; name: string; email: string } | null;
  scopes: string | null;
  webhookConfigured: boolean;
  webhookUrl: string | null;
  recentWebhookErrors: number;
  syncErrorCount: number;
  health: XeroConnectionHealth;
  connectionStatus: "healthy" | "needs_reauth" | null;
  lastRefreshError: string | null;
  orgShortCode: string | null;
  orgBaseCurrency: string | null;
};

/** One connected Zoho Books organisation as the status card shows it. Never a token. */
export type BooksConnectionStatusRow = {
  organizationId: string;
  organizationName: string | null;
  legalEntity: "london_auction_xchange" | "london_art_exchange" | null;
  connectedBy: { id: string; name: string } | null;
  connectedAt: string | null;
  lastRefreshedAt: string | null;
  status: "healthy" | "needs_reauth";
  /** A short code such as `zoho_books_invalid_grant`, never Zoho's text. */
  lastRefreshErrorCode: string | null;
  /**
   * True for a row that is not the one connection of a legal entity: it has no entity, or shares
   * one with another row. Staff can only disconnect it.
   */
  orphan: boolean;
};

export type BooksConnectionStatusPayload = {
  /** Whether the Books sign-in settings are present; without them nothing can be connected. */
  configured: boolean;
  /**
   * The companies this read covers, by name, whether or not each is connected: the page lists
   * these and nothing else, so no company is named in the web app.
   */
  entities: { legalEntity: "london_auction_xchange" | "london_art_exchange"; legalName: string }[];
  connections: BooksConnectionStatusRow[];
};

export type BooksConnectFailureCode =
  | "invalid_request"
  | "protected_organization"
  | "invalid_state"
  | "authorisation_refused"
  | "organisation_not_available"
  | "zoho_unavailable"
  | "store_unavailable"
  | "not_configured";

export interface IBooksConnectionAdminService {
  /** The Accounting page's read: only the company this staff app may see; no orphans. */
  getStatus(): Promise<BooksConnectionStatusPayload>;
  /** Finance › Integrations › Zoho Books: both companies' connections and the orphans. */
  getManagement(): Promise<BooksConnectionStatusPayload>;
  buildConsentUrl(input: {
    userId: string;
    /** The staff sign-in session; the callback must come from the same one. */
    sessionId: string;
    organizationId: string;
    entity: string;
  }): Promise<{ ok: true; url: string } | { ok: false; code: BooksConnectFailureCode }>;
  completeOAuth(input: {
    userId: string;
    sessionId: string;
    state: string;
    code: string;
  }): Promise<
    | { ok: true; organizationId: string; organizationName: string }
    | { ok: false; code: BooksConnectFailureCode }
  >;
  disconnect(input: {
    organizationId: string;
    actorUserId: string;
  }): Promise<{ ok: true } | { ok: false; code: "store_unavailable" | "not_configured" }>;
}

export interface IXeroAdminApplicationService {
  getStatusPayload(): Promise<XeroStatusPayload>;
  buildConsentUrl(
    userId: string,
  ): Promise<{ ok: true; url: string } | { ok: false; error: string }>;
  completeOAuth(input: {
    userId: string;
    state: string;
    callbackFullUrl: string;
  }): Promise<{ ok: true } | { ok: false; message: string }>;
  disconnect(): Promise<{ ok: true } | { ok: false; error: string }>;
}

export type { AdminNavCounts } from "../../admin/admin-nav-counts.service.js";
export type { AdminKpiPeriodDays, AdminKpiTrendBundle } from "../admin-kpi-trend.js";
import type { AdminSubmissionsListSummary } from "@auction/persistence/interfaces";
import type { AdminLotsListSummary } from "../../admin/admin-lots-list-summary.service.js";
import type { AdminSalesListSummary } from "../../admin/admin-sales-list-summary.service.js";
export type {
  AdminLotsLensCounts,
  AdminLotsListSummary,
} from "../../admin/admin-lots-list-summary.service.js";
export type {
  AdminSalesLensCounts,
  AdminSalesListSummary,
} from "../../admin/admin-sales-list-summary.service.js";

export interface IAdminDashboardMetricsService
  extends IAdminNavCountsQueryService,
    IAdminKpiTrendsQueryService,
    IAdminCatalogListSummariesQueryService {}

export interface IAdminNavCountsQueryService {
  getNavCounts(): Promise<AdminNavCounts>;
}

export interface IAdminKpiTrendsQueryService {
  getLotsTrend(periodDays: AdminKpiPeriodDays): Promise<AdminKpiTrendBundle>;
  getLotsEndedTrend(periodDays: AdminKpiPeriodDays): Promise<AdminKpiTrendBundle>;
  /** Lots open for bidding each day. */
  getLotsLiveTrend(periodDays: AdminKpiPeriodDays): Promise<AdminKpiTrendBundle>;
  getLotsHammerTrend(periodDays: AdminKpiPeriodDays): Promise<AdminKpiTrendBundle>;
  getPaymentsTrend(periodDays: AdminKpiPeriodDays): Promise<AdminKpiTrendBundle>;
  getSalesTrend(periodDays: AdminKpiPeriodDays): Promise<AdminKpiTrendBundle>;
  getPayoutsTrend(periodDays: AdminKpiPeriodDays): Promise<AdminKpiTrendBundle>;
  getSubmissionsTrend(periodDays: AdminKpiPeriodDays): Promise<AdminKpiTrendBundle>;
}

export interface IAdminCatalogListSummariesQueryService {
  getSalesListSummary(): Promise<AdminSalesListSummary>;
  getLotsListSummary(): Promise<AdminLotsListSummary>;
  getSubmissionsListSummary(userId: string): Promise<AdminSubmissionsListSummary>;
}

export interface IAdminPayoutApplicationService {
  adminListPage(
    filter: import("../../interfaces/payout.js").AdminListPayoutsFilter & {
      limit: number;
      offset: number;
    },
  ): Promise<import("../../admin/admin-payout-list-query.service.js").AdminPayoutListPage>;
  adminSettlementPreview(legalEntityId: string): Promise<unknown>;
  createSettlement(
    actorUserId: string,
    input: {
      legalEntityId: string;
      reason: string;
      periodStart?: Date;
      confirmed?: import("../payout.js").ConfirmedSettlement;
    },
  ): Promise<{ ok: true; payout: unknown } | { ok: false; reason: string }>;
  moveLineToNextPayout(
    actorUserId: string,
    input: { payoutId: string; lineId: string; reason: string },
  ): Promise<import("../payout.js").HeldLineMoveOutcome>;
  moveHeldLineBack(
    actorUserId: string,
    input: { lineId: string; reason: string },
  ): Promise<import("../payout.js").HeldLineMoveOutcome>;
  addAdjustment(
    actorUserId: string,
    payoutId: string,
    body: import("@auction/validators").CreatePayoutAdjustmentInput,
  ): Promise<unknown>;
  markPaid(
    actorUserId: string,
    payoutId: string,
    body: { stripeTransferId: string; reason: string },
  ): Promise<unknown>;
  retryFailedTransfer(
    actorUserId: string,
    payoutId: string,
    reason: string,
  ): Promise<import("../../admin/admin-failed-payout-retry.service.js").FailedPayoutRetryOutcome>;
  sendNowPreview(
    payoutId: string,
  ): Promise<import("../../admin/admin-payout-send-now.service.js").SendNowPreview>;
  sendNow(
    actorUserId: string,
    payoutId: string,
    request: import("../../admin/admin-payout-send-now.service.js").SendNowRequest,
  ): Promise<import("../../admin/admin-payout-send-now.service.js").SendNowOutcome>;
  resolveBlockedPayout(
    actorUserId: string,
    payoutId: string,
    body: import("@auction/validators").ResolveBlockedPayoutInput,
  ): Promise<
    import("../../admin/admin-blocked-payout-resolution.service.js").BlockedPayoutResolutionOutcome
  >;
  adminManualReverse(
    actor: import("../payout.js").PayoutReversalActor,
    payoutId: string,
    input: { reason: string },
  ): Promise<unknown>;
  resolveStatementPdf(
    payoutId: string,
  ): Promise<import("../finance-routes/finance-payout-statement.js").PayoutStatementOutcome>;
}

export type { FinanceIssueSnapshot, StripeConnectRequirementEntityRow };

export interface IAdminFinanceIssueSnapshotQueryService {
  getFinanceIssueSnapshot(): Promise<FinanceIssueSnapshot>;
  listStripeConnectRequirementEntities(): Promise<StripeConnectRequirementEntityRow[]>;
}

export interface IAdminManualReviewPaymentQueryService {
  listManualReviewPayments(): Promise<
    import("../../../admin/admin-route-dtos.js").AdminManualReviewPaymentRow[]
  >;
  countManualReviewPayments(): Promise<number>;
}

export interface IAdminFinanceDashboardQueryService
  extends IAdminFinanceIssueSnapshotQueryService,
    IAdminManualReviewPaymentQueryService {}

export type AdminFinanceRouteServices = {
  /** Finance › Accounting: documents sent to the books, and trying a refused one again. */
  accountingQueue: IAccountingQueueService;
  payments: IAdminPaymentsApplicationService;
  stripeConnect: IAdminStripeConnectApplicationService;
  xero: IXeroAdminApplicationService;
  /** Finance › Accounting: connect, show and disconnect the Zoho Books organisations. */
  books: IBooksConnectionAdminService;
  payouts: IAdminPayoutApplicationService;
};
