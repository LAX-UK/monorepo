import type { adminReviewTask } from "@auction/db/schema";
import type { LegalEntityStatus } from "@auction/types";
import type { InferSelectModel } from "drizzle-orm";

export type RedactedDomainEventRow = {
  id: number;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: unknown;
  actorUserId: string | null;
  actingLegalEntityId: string | null;
  occurredAt: Date;
};

/** One audit event with who did it. Payload is as stored: callers redact before showing it. */
export type AuditLogRecord = {
  id: number;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: unknown;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  /** True when the actor holds a staff role; false for clients and system events. */
  actorIsStaff: boolean;
  actingLegalEntityId: string | null;
  occurredAt: Date;
};

export type AuditLogSearchInput = {
  limit: number;
  offset: number;
  /** Order by time of event; defaults to `at_desc` (newest first). */
  sort?: "at_desc" | "at_asc";
  /** Matches the event type, the entity id and the actor's name or email. */
  q?: string;
  /**
   * Whether `q` may match the name or email of a client actor. Staff actors always match; client
   * identities match only for callers who may see them, so search cannot reveal a hidden name.
   */
  matchClientActors?: boolean;
  actorUserId?: string;
  /** Exact event types. */
  eventTypes?: readonly string[];
  /** Event-type prefixes; an event matches when it starts with any of them. */
  eventTypePrefixes?: readonly string[];
  aggregateType?: string;
  aggregateId?: string;
  /** Inclusive London calendar days, `YYYY-MM-DD`. */
  fromDay?: string;
  toDay?: string;
};

export type AuditLogSearchResult = { rows: AuditLogRecord[]; total: number };

export type AuditActorRecord = {
  userId: string;
  name: string;
  email: string;
  isStaff: boolean;
};

export type FinanceIssueSnapshot = {
  failedPayoutCount: number;
  /** Payouts in `transfer_blocked`: Stripe already holds a transfer staff must resolve. */
  blockedPayoutCount: number;
  legalEntitiesWithStripeConnectRequirementsCount: number;
  staleBlockedScheduledPayoutCount: number;
  entitiesPendingReviewCount: number;
  artistsPendingApprovalCount: number;
  staleKycSessionsCount: number;
  documentsAwaitingReviewCount: number;
  staleLeadOrganisationsCount: number;
};

export type StripeConnectRequirementEntityRow = {
  id: string;
  displayName: string;
  status: string;
  stripeConnectRequirementsCurrentlyDue: string[];
};

/** Rows for `/admin/onboarding-issues` — mirrors onboarding issues reader selects. */
export type AdminOnboardingLegalEntityRow = {
  id: string;
  displayName: string;
  status: LegalEntityStatus;
  createdAt: Date;
  updatedAt: Date;
  statusChangedAt: Date | null;
};

export type AdminOnboardingArtistRow = {
  id: string;
  displayName: string;
  status: string;
  createdAt: Date;
};

export type AdminOnboardingKycSessionRow = {
  id: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  provider: string;
  status: string;
  createdAt: Date;
};

export type AdminOnboardingDocumentRow = {
  id: string;
  legalEntityId: string;
  entityDisplayName: string;
  uploadObjectId: string;
  uploadedAt: Date;
};

export type AdminOnboardingStaleLeadRow = {
  id: string;
  displayName: string;
  createdAt: Date;
};

export type AdminOnboardingIssues = {
  entitiesPendingReview: AdminOnboardingLegalEntityRow[];
  artistsPendingApproval: AdminOnboardingArtistRow[];
  staleKycSessions: AdminOnboardingKycSessionRow[];
  documentsAwaitingReview: AdminOnboardingDocumentRow[];
  staleLeadOrganisations: AdminOnboardingStaleLeadRow[];
};

export type AdminOnboardingIssuesTab =
  | "entities"
  | "artists"
  | "kyc"
  | "organizations"
  | "documents";

export type AdminOnboardingIssuesCrossSummary = {
  queueTotal: number;
  entities: number;
  artists: number;
  kyc: number;
  organizations: number;
  documents: number;
};

export type AdminOnboardingEntitiesLensSummary = {
  total: number;
  docsReceived: number;
  underReview: number;
};

export type AdminOnboardingArtistsLensSummary = {
  total: number;
};

export type AdminOnboardingKycLensSummary = {
  total: number;
  created: number;
  requiresInput: number;
  processing: number;
};

export type AdminOnboardingDocumentsLensSummary = {
  total: number;
};

export type AdminOnboardingOrganizationsLensSummary = {
  total: number;
};

export type AdminOnboardingIssuesLensSummary =
  | { tab: "entities"; summary: AdminOnboardingEntitiesLensSummary }
  | { tab: "artists"; summary: AdminOnboardingArtistsLensSummary }
  | { tab: "kyc"; summary: AdminOnboardingKycLensSummary }
  | { tab: "organizations"; summary: AdminOnboardingOrganizationsLensSummary }
  | { tab: "documents"; summary: AdminOnboardingDocumentsLensSummary };

export type AdminOnboardingIssuesListResult<T> = {
  rows: T[];
  total: number;
};

/** Base row before domain-event enrichment for `/admin/payments/manual-review`. */
export type ManualReviewPaymentBaseRow = {
  paymentId: string;
  lotId: string;
  lotTitle: string;
  lotNumber: number | null;
  winnerUserId: string;
  winnerEmail: string;
  sellerLegalEntityId: string;
  sellerDisplayName: string;
  sellerStatus: string;
  sellerArchivedAt: Date | null;
  amount: string;
  /** Money was taken for the invoice (a charge is recorded, or a transfer arrived). */
  moneyHeld: boolean;
  /** What a refund may still return, in pence: the amount less what was already refunded. */
  refundablePence: number;
  createdAt: Date;
};

/** `/admin/payments/manual-review` row shape (after enrichment). */
export type AdminManualReviewPaymentRow = {
  paymentId: string;
  lotId: string;
  lotTitle: string;
  lotNumber: number | null;
  winnerUserId: string;
  winnerEmail: string;
  sellerLegalEntityId: string;
  sellerDisplayName: string;
  sellerStatus: string;
  sellerArchivedAt: Date | null;
  amount: string;
  currency: "GBP";
  /** Money was taken for the invoice, so "Refund buyer" has something to return. */
  moneyHeld: boolean;
  /** What a refund may still return, as an amount in pounds. */
  refundableAmount: string;
  archiveReason: string | null;
  archiveTimestamp: Date | null;
  manualReviewReason:
    | "seller_archived"
    | "high_value"
    | "seller_archived_and_high_value"
    | "aml_hold"
    | "source_of_funds_required"
    | null;
  /** Pending SoF case id when manualReviewReason is source_of_funds_required. */
  sourceOfFundsCaseId: string | null;
  /** The total is above what an online payment takes, so finance records its bank transfer. */
  overOnlineLimit?: boolean;
  createdAt: Date;
};

export type AdminReviewTaskRow = InferSelectModel<typeof adminReviewTask>;
