import type {
  FailedJobBatchResult,
  FailedJobDetail,
  FailedJobDiscardReason,
  FailedJobList,
} from "@auction/types";
import type {
  AdminFailedJobsQuery,
  adminMarketingEventsReplayBodySchema,
} from "@auction/validators";
import type { z } from "zod";
import type { AdminMarketingEventsService } from "../../admin/admin-marketing-events.service.js";
import type { AdminSavedViewService } from "../../admin/admin-saved-view.service.js";
import type { AdminStaffEmailChangeService } from "../../admin/admin-staff-email-change.service.js";
import type { AdminTwoFactorResetService } from "../../admin/admin-two-factor-reset.service.js";
import type { AdminDataRequestsService } from "../../admin/data-requests/admin-data-requests.service.js";
import type { AdminHomeMetricsService } from "../../admin/home-metrics/admin-home-metrics.service.js";
import type { AdminHomeSummaryService } from "../../admin/home-summary/admin-home-summary.service.js";
import type { AdminHomeTodayService } from "../../admin/home-summary/admin-home-today.service.js";
import type { StaffAccessAdminService } from "../../admin/staff-access-admin.service.js";
import type { DeliveryOpsApplicationService } from "../../delivery-ops.application.service.js";
import type { InventoryMoveServices } from "../../inventory/inventory-move-services.js";
import type { TwoFactorPolicyService } from "../../security/two-factor-policy.service.js";
import type { IStaffStepUpGuard } from "../../staff-step-up.service.js";
import type { LaxAdminRolesService } from "../../staff/lax-admin-roles.service.js";
import type { StaffRolesAdminService } from "../../staff/staff-roles-admin.service.js";
import type { IAdminDeliveriesService } from "../admin-deliveries-service.js";
import type { IAtgAdminService } from "../atg-admin-service.js";
import type { IBidCeilingSettingsService } from "../bid-ceiling-settings-service.js";
import type { IBuyerAgentAuthorisationService } from "../buyer-agent-authorisation-service.js";
import type { ICollectionDeskService } from "../collection-desk-service.js";
import type { ICollectionSettingsAdminService } from "../collection-settings-service.js";
import type {
  ICollectionStorageAdminService,
  ICollectionStorageFollowUpService,
} from "../collection-storage-service.js";
import type { IEnquiryQuarantineDesk } from "../enquiry-quarantine.js";
import type { IIdempotencyStore } from "../idempotency-store.js";
import type {
  IEnquiryReplies,
  IEnquiryReplyDrafts,
  IEnquiryRouting,
  IMarketingEnquiryDesk,
} from "../marketing-enquiry-service.js";
import type { IOnsiteEventAdminService } from "../onsite-event-admin-service.js";
import type { IOnsiteEventStaffCheckInService } from "../onsite-event-staff-check-in-service.js";
import type { IStaffDeliveryQuoteService } from "../organisation-buying-service.js";
import type {
  IDealArtworkSearch,
  IEnquiryConversion,
  IPrivateSaleDealDesk,
} from "../private-sale-deal-desk.js";
import type { IPurchaseProblemDesk } from "../purchase-problem-desk-service.js";
import type {
  ActorContext,
  IQueueInspector,
  IQueueMutator,
  JobDetail,
  JobSummary,
  QueueJobStatus,
  QueueOverview,
} from "../queue-inspector.js";

export type AdminMarketingEventsReplayBody = z.infer<typeof adminMarketingEventsReplayBodySchema>;

export interface IAdminJobQueuesApplicationService {
  list(): Promise<QueueOverview[]>;
  jobs(
    queueName: string,
    status: QueueJobStatus,
    page: { offset: number; limit: number },
  ): Promise<{ jobs: JobSummary[]; total: number }>;
  job(queueName: string, jobId: string): Promise<JobDetail | null>;
  retry(queueName: string, jobId: string, actor: ActorContext): Promise<void>;
  pause(queueName: string, actor: ActorContext): Promise<void>;
  resume(queueName: string, actor: ActorContext): Promise<void>;
  replayFromDlq(dlqJobId: string, actor: ActorContext, confirmIdempotency: boolean): Promise<void>;
}

/** Staff review of failed jobs and integration deliveries (see AdminFailedJobsService). */
export interface IAdminFailedJobsService {
  list(query: AdminFailedJobsQuery, actor: ActorContext): Promise<FailedJobList>;
  detail(id: string, actor: ActorContext): Promise<FailedJobDetail | null>;
  retry(
    ids: readonly string[],
    confirmRepeat: boolean,
    actor: ActorContext,
  ): Promise<FailedJobBatchResult>;
  discard(
    ids: readonly string[],
    reason: FailedJobDiscardReason,
    note: string | undefined,
    actor: ActorContext,
  ): Promise<FailedJobBatchResult>;
  restore(ids: readonly string[], actor: ActorContext): Promise<FailedJobBatchResult>;
}

export interface IAdminMarketingEventsApplicationService {
  replay(body: AdminMarketingEventsReplayBody): ReturnType<AdminMarketingEventsService["replay"]>;
  stats(days: number): ReturnType<AdminMarketingEventsService["stats"]>;
}

export type IAdminOnsiteEventsApplicationService = IOnsiteEventAdminService &
  IOnsiteEventStaffCheckInService;

export type AdminSatelliteRouteServices = {
  jobQueues: IAdminJobQueuesApplicationService;
  failedJobs: IAdminFailedJobsService;
  marketingEvents: IAdminMarketingEventsApplicationService;
  onsiteEvents: IAdminOnsiteEventsApplicationService;
  deliveryOps: DeliveryOpsApplicationService;
  /** The numbers behind the Bid admin home. */
  homeMetrics: Pick<AdminHomeMetricsService, "getMetrics">;
};

/**
 * Contact form enquiries and buyers' purchase problems in the staff work inbox, and the private
 * sale deals that private sale enquiries become.
 */
export type AdminEnquiryRouteServices = {
  marketingEnquiries: IMarketingEnquiryDesk;
  /** Staff replies to the sender; null while `ENQUIRY_STAFF_REPLIES_ENABLED` is off, and the route is then 404. */
  enquiryReplies: IEnquiryReplies | null;
  /** Reply drafts and who is writing; null with the staff replies, and the routes are then 404. */
  enquiryReplyDrafts: IEnquiryReplyDrafts | null;
  /** Inbound mail held back from every thread, for staff to attach or discard. */
  enquiryQuarantine: IEnquiryQuarantineDesk;
  enquiryRouting: IEnquiryRouting;
  purchaseProblems: IPurchaseProblemDesk;
  privateSaleDeals: IPrivateSaleDealDesk;
  enquiryConversion: IEnquiryConversion;
  /** The register originals staff choose from for a deal's artwork. */
  dealArtworks: IDealArtworkSearch;
};

/** Third-party integrations staff operate from the admin (composed in the container root). */
export type AdminIntegrationRouteServices = {
  /** What needs people on the Bid admin home: the queues and the work assigned to you. */
  homeSummary: Pick<AdminHomeSummaryService, "getSummary">;
  /** Today's timeline on the Bid admin home. */
  homeToday: Pick<AdminHomeTodayService, "getToday">;
  atg: IAtgAdminService;
  /** Staff manage an organisation's buyer-agent authorisations from its legal entity record. */
  buyerAgentAuthorisations: IBuyerAgentAuthorisationService;
  /** The saleroom team prices the courier quotes buyers ask for on won lots. */
  deliveryQuotes: IStaffDeliveryQuoteService;
  /** The Deliveries list: every lot a buyer wants delivered, from asking for a price to the door. */
  deliveries: IAdminDeliveriesService;
  /** Requests for a copy of a person's data, answered through Identity's internal routes. */
  dataRequests: Pick<
    AdminDataRequestsService,
    | "list"
    | "summary"
    | "findAccount"
    | "record"
    | "create"
    | "patch"
    | "extend"
    | "close"
    | "continueDownload"
    | "eraseEnquiries"
    | "dealHolds"
    | "erasureHoldsNeedingStaff"
    | "rerunHeldErasure"
  >;
  /** Originals moving between LAX Bid and lax.art. */
  inventoryMoves: InventoryMoveServices;
  /** The bid ceiling of a lot, a sale and the platform. */
  bidCeilings: IBidCeilingSettingsService;
  /** A place's collection hours, rules and closures. */
  collectionSettings: ICollectionSettingsAdminService;
  /** A place's storage terms and its "Raise storage invoices" switch. */
  collectionStorage: ICollectionStorageAdminService;
  /** Lots left past their collect-by day: extend free storage, waive the charges. */
  collectionStorageFollowUp: ICollectionStorageFollowUpService;
  /** The day's visits, hand-over, missed visits and booking for a client. */
  collectionDesk: ICollectionDeskService;
};

/** Wired in the container root because the policy client lives outside the admin graph. */
export type AdminStaffSecurityRouteServices = {
  staffTwoFactorPolicy: Pick<TwoFactorPolicyService, "readStaffPolicy" | "setStaffPolicy">;
  twoFactorReset: Pick<AdminTwoFactorResetService, "reset">;
  staffEmailChange: Pick<AdminStaffEmailChangeService, "change" | "cancel" | "kycRecord">;
  staffAccess: Pick<
    StaffAccessAdminService,
    "summaries" | "detail" | "myTools" | "myFailedJobSources"
  >;
  /** A staff member's Bid roles, role changes and the access review. */
  staffRoles: Pick<StaffRolesAdminService, "overview" | "assign" | "remove" | "accessReview">;
  /** A person's LAX Admin roles on the same staff record, and changes to them. */
  laxAdminRoles: Pick<LaxAdminRolesService, "overview" | "assign" | "remove">;
  savedViews: Pick<AdminSavedViewService, "list" | "create" | "rename" | "reorder" | "remove">;
  /** Whether the signed-in staff member's Identity session is recent enough (step-up). */
  stepUp: IStaffStepUpGuard;
  /** Replays a staff money action when the same Idempotency-Key is sent again. */
  idempotencyStore: IIdempotencyStore;
};

export type { IQueueInspector, IQueueMutator };
