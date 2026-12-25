import type { PlaceBidWithIdempotencyOutcome } from "@auction/bidding-runtime";
import type {
  AttentionItem,
  EmailEventRow,
  EmailOutboxRow,
  EmailSuppressionRow,
  ListSubmissionsFilter,
  RedactedDomainEventRow,
} from "@auction/persistence/interfaces";
import type { StaffRoles } from "@auction/types";
import type { Result } from "neverthrow";
import type { AdminReviewTaskRow } from "../../../admin/admin-route-dtos.js";
import type {
  AdminLegalEntityBrowseParams,
  AdminLegalEntityBrowseResult,
} from "../../../lib/admin-legal-entity-browse.js";
import type { AdminTodayMetrics } from "../../admin-metrics.service.js";
import type { AdminSaleOperationsSnapshotService } from "../../admin-sale-operations-snapshot.service.js";
import type { AdminLegalEntityBrowsePage } from "../../admin/admin-legal-entity-browse-query.service.js";
import type {
  AdminOnboardingIssuesPage,
  AdminOnboardingIssuesPageRow,
} from "../../admin/admin-onboarding-issues-query.service.js";
import type { ILiftEmailBlockService } from "../../admin/email-delivery/lift-email-block.service.js";
import type { IPersonEmailDeliveryService } from "../../admin/email-delivery/person-email-delivery.service.js";
import type { PaddleServiceError } from "../../paddle.service.js";
import type { SaleroomCheckInService } from "../../saleroom-check-in.service.js";
import type {
  AdminPaddleChangeInput,
  AdminPaddleUndoCheckInInput,
} from "../admin-live-bidding-ports.js";
import type { IDisplayOverlayService } from "../display-overlay-service.js";
import type { IDisplayPairingService } from "../display-pairing-service.js";
import type {
  ISaleroomDisplayControlService,
  ISaleroomSessionControlService,
  ISaleroomSessionReadService,
} from "../saleroom-service.js";
import type {
  IAdminFinanceIssueSnapshotQueryService,
  IAdminManualReviewPaymentQueryService,
} from "./admin-finance-routes.js";
import type { IAdminTelephoneBookingApplicationService } from "./admin-telephone-booking-routes.js";

export type { RedactedDomainEventRow };

export interface IAdminDomainEventQueryService {
  listRedacted(input: {
    limit: number;
    offset?: number;
    eventTypePrefix?: string;
    aggregateType?: string;
    aggregateId?: string;
    includePii: boolean;
  }): Promise<RedactedDomainEventRow[]>;
}

export type AdminAuditLogSearch = {
  limit: number;
  offset: number;
  sort?: "at_desc" | "at_asc";
  q?: string;
  actorUserId?: string;
  view?: import("@auction/types").AuditLogView;
  eventTypes?: readonly string[];
  aggregateType?: string;
  aggregateId?: string;
  fromDay?: string;
  toDay?: string;
  /** The caller holds `audit.read_pii`: client identities and unredacted fields are visible. */
  includePii: boolean;
};

/** Who did it, as far as the caller may see. Client identities are hidden without `audit.read_pii`. */
export type AdminAuditActor = {
  kind: "staff" | "client";
  name: string | null;
  email: string | null;
};

export type AdminAuditLogEntry = {
  id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  /** Minimised for the caller and never carries credentials. */
  payload: unknown;
  actorUserId: string | null;
  actor: AdminAuditActor | null;
  actingLegalEntityId: string | null;
  occurredAt: Date;
};

export type AdminAuditActorOption = { userId: string; name: string; email: string };

export interface IAdminAuditLogService {
  search(input: AdminAuditLogSearch): Promise<{ rows: AdminAuditLogEntry[]; total: number }>;
  searchActors(input: {
    q?: string;
    limit: number;
    includePii: boolean;
  }): Promise<AdminAuditActorOption[]>;
}

export type {
  AdminLegalEntityBrowseParams,
  AdminLegalEntityBrowseResult,
  AdminLegalEntityBrowseRow,
} from "../../../lib/admin-legal-entity-browse.js";

export interface IAdminOnboardingIssuesQueryService {
  getPage(input: {
    tab: import("@auction/persistence/interfaces").AdminOnboardingIssuesTab;
    limit: number;
    offset: number;
  }): Promise<AdminOnboardingIssuesPage>;
  getSelectedItem(input: {
    tab: import("@auction/persistence/interfaces").AdminOnboardingIssuesTab;
    id: string;
  }): Promise<AdminOnboardingIssuesPageRow | null>;
}

export interface IAdminReviewTaskQueryService {
  listPendingAdminReviewTasks(
    kind: "lot_artist_backfill" | "lot_withdrawal_request",
  ): Promise<AdminReviewTaskRow[]>;
  countPendingAdminReviewTasks(
    kind: "lot_artist_backfill" | "lot_withdrawal_request",
  ): Promise<number>;
}

export interface IAdminLegalEntityBrowseQueryService {
  getPage(params: AdminLegalEntityBrowseParams): Promise<AdminLegalEntityBrowsePage>;
  searchLegalEntitiesBrowse(
    params: AdminLegalEntityBrowseParams,
  ): Promise<AdminLegalEntityBrowseResult>;
}

export interface IAdminEmailApplicationService {
  listOutbox(input: {
    status?: EmailOutboxRow["status"];
    limit: number;
    offset: number;
  }): Promise<EmailOutboxRow[]>;
  listEvents(input: { messageId: string }): Promise<EmailEventRow[]>;
  listSuppressions(input: { limit: number; offset: number }): Promise<EmailSuppressionRow[]>;
}

export interface IAdminOpsReadService {
  getTodayMetrics(): Promise<AdminTodayMetrics>;
  getBidsPerMinute(): Promise<number>;
  listAttentionFeed(): Promise<AttentionItem[]>;
  countPendingSubmissions(filter: Omit<ListSubmissionsFilter, "limit" | "offset">): Promise<number>;
  countQualityGapsForAdminApi(): Promise<number>;
  countSubmissionsBySellersForAdminApi(sellerIds: readonly string[]): Promise<number>;
}

export interface IAdminRequestLifecycleService {
  reconcileAdminRequestCookie(input: {
    actorUserId: string;
    cookieHeader: string | undefined;
  }): Promise<void>;
  isSuspended(userId: string): Promise<boolean>;
}

export interface IAdminSaleroomApplicationService {
  goLive: ISaleroomSessionControlService["goLive"];
  pause: ISaleroomSessionControlService["pause"];
  resume: ISaleroomSessionControlService["resume"];
  advanceToLot: ISaleroomSessionControlService["advanceToLot"];
  hammerCurrentLot: ISaleroomSessionControlService["hammerCurrentLot"];
  noSaleCurrentLot: ISaleroomSessionControlService["noSaleCurrentLot"];
  closeSession: ISaleroomSessionControlService["closeSession"];
  getSessionStatuses: ISaleroomSessionReadService["getSessionStatuses"];
  getSessionWithRecentEvents: ISaleroomSessionReadService["getSessionWithRecentEvents"];
  getLotSnapshot: ISaleroomSessionReadService["getLotSnapshot"];
  publishClerkPaddleBidSummary: ISaleroomDisplayControlService["publishClerkPaddleBidSummary"];
  getOperationsSnapshot: AdminSaleOperationsSnapshotService["getSnapshot"];
  listOperationsRadar: AdminSaleOperationsSnapshotService["listOperationsRadar"];
}

export interface IAdminSaleroomCheckInApplicationService {
  searchCandidates: SaleroomCheckInService["searchCandidates"];
  checkInBidder: SaleroomCheckInService["checkInBidder"];
  listExpectedGuests(saleId: string): Promise<import("@auction/types").SaleExpectedGuestsSummary>;
}

export type AdminLiveBiddingRateLimitError = {
  message: string;
  status: 429;
  code: "rate_limited";
};

export type AdminPlacePaddleBidResult =
  | PlaceBidWithIdempotencyOutcome
  | {
      type: "ok_with_summary";
      body: { data: { amount: string } };
      bidCount: number;
    };

export type ClerkPaddleBidHttpResult = {
  httpStatus: number;
  body: unknown;
};

export interface IAdminLiveBiddingApplicationService {
  placeClerkPaddleBid(input: {
    saleId: string;
    lotId: string;
    paddleNumber: number;
    amount: number;
    clerkUserId: string;
    maxAutoBidAmount?: number | undefined;
    largeBidConfirmation?: string | undefined;
    idempotencyKey?: string | undefined;
  }): Promise<ClerkPaddleBidHttpResult>;
  placePaddleBid(input: {
    saleId: string;
    lotId: string;
    paddleNumber: number;
    amount: number;
    clerkUserId: string;
    maxAutoBidAmount?: number | undefined;
    largeBidConfirmation?: string | undefined;
    idempotencyKey?: string | undefined;
  }): Promise<AdminPlacePaddleBidResult>;
  placeTelephoneBid(input: {
    lotId: string;
    buyerUserId: string;
    buyerLegalEntityId: string;
    amount: number;
    clerkUserId: string;
    maxAutoBidAmount?: number | undefined;
    largeBidConfirmation?: string | undefined;
    telephoneBookingId?: string | undefined;
    idempotencyKey?: string | undefined;
  }): Promise<PlaceBidWithIdempotencyOutcome>;
  changePaddle(
    input: AdminPaddleChangeInput,
  ): Promise<
    Result<
      import("../../paddle.service.js").PaddleChangeOutcome,
      PaddleServiceError | AdminLiveBiddingRateLimitError
    >
  >;
  undoCheckIn(input: AdminPaddleUndoCheckInInput): Promise<Result<void, PaddleServiceError>>;
  listSaleRoster(saleId: string): Promise<import("../../paddle.service.js").PaddleRosterEntry[]>;
}

export interface IAdminSaleroomDisplayService {
  approvePairing: IDisplayPairingService["approvePairing"];
  revokePairing: IDisplayPairingService["revokePairing"];
  listDevices: IDisplayPairingService["listDevices"];
  setOverlay: IDisplayOverlayService["setOverlay"];
  clearOverlay: IDisplayOverlayService["clearOverlay"];
}

export interface IAdminWorkItemsQueryService {
  listWorkItems(input: {
    actorUserId: string;
    actorRole: import("@auction/types").UserRole;
    actorStaffRoles: StaffRoles | undefined;
    query: import("@auction/validators").AdminWorkItemsQuery;
  }): Promise<import("@auction/validators").AdminWorkItemsResponseDto>;
  /** Work assigned to one person: the total and overdue over the whole set, and the top rows. */
  assignedTo(
    viewer: {
      userId: string;
      role: import("@auction/types").UserRole;
      staffRoles: StaffRoles | undefined;
    },
    rows: number,
  ): Promise<import("../../admin/admin-work-items.service.js").AssignedWorkSummary>;
}

export interface IAdminSaleReadinessQueryService {
  listReadiness(limit: number): Promise<import("@auction/validators").AdminSaleReadinessRowDto[]>;
  listHomeSales(
    limit: number,
    department: string,
  ): Promise<import("@auction/validators").AdminHomeSalesDto>;
  /** How many listed sales are live, without reading any of them. */
  countLiveSales(): Promise<number>;
}

export type AdminOperationsRouteServices = {
  requestLifecycle: IAdminRequestLifecycleService;
  ops: IAdminOpsReadService;
  workItems: IAdminWorkItemsQueryService;
  saleReadiness: IAdminSaleReadinessQueryService;
  domainEvents: IAdminDomainEventQueryService;
  auditLog: IAdminAuditLogService;
  financeIssueSnapshot: IAdminFinanceIssueSnapshotQueryService;
  manualReviewPayments: IAdminManualReviewPaymentQueryService;
  reviewTasks: IAdminReviewTaskQueryService;
  email: IAdminEmailApplicationService;
  emailDelivery: IPersonEmailDeliveryService;
  emailBlockLift: ILiftEmailBlockService;
  display: IAdminSaleroomDisplayService;
  saleroom: IAdminSaleroomApplicationService;
  saleroomCheckIn: IAdminSaleroomCheckInApplicationService;
  liveBidding: IAdminLiveBiddingApplicationService;
  telephoneBookings: IAdminTelephoneBookingApplicationService;
};
