import type { HomeQueueAgeKey } from "@auction/persistence/interfaces";
import {
  AML_REVIEW_ACCESS,
  ARTISTS_ACCESS,
  COLLECTIONS_READ_ACCESS,
  CONDITION_REPORTS_READ_ACCESS,
  CONSIGNMENT_INBOX_READ_ACCESS,
  type CapabilityRequirement,
  DATA_REQUESTS_MANAGE_ACCESS,
  DELIVERIES_READ_ACCESS,
  ENQUIRIES_ACCESS,
  FAILED_JOBS_ANY_SOURCE_READ_ACCESS,
  FINANCE_ACCESS,
  LEGAL_ENTITY_BROWSE_ACCESS,
  LOTS_READ_ACCESS,
  LOT_FULFILMENT_ACCESS,
  ONBOARDING_QUEUES_ACCESS,
  PRIVATE_SALE_DEALS_READ_ACCESS,
  PURCHASE_PROBLEMS_ACCESS,
  SALEROOM_ACCESS,
  SUBMISSIONS_READ_ACCESS,
  adminRoutes,
} from "@auction/types";
import { HOME_QUEUE_RULES, type HomeQueueId, type HomeQueueToneRule } from "@auction/validators";
import type { AdminNavCountKey } from "../admin-nav-count-keys.js";

/** Where a queue's number comes from: the same counters the menu badges are drawn from. */
export type HomeQueueSource =
  | { from: "nav"; key: AdminNavCountKey }
  | { from: "dataRequests" }
  | { from: "deliveries" }
  | { from: "purchaseProblems" }
  | { from: "inbox" }
  | { from: "enquiries" }
  | { from: "privateSales" };

export type HomeQueueDefinition = {
  /** One id per menu badge, from the registry the menu's tones are read from. */
  id: HomeQueueId;
  /** What is waiting, without the number. */
  label: string;
  /** The page the menu item opens, which the count is the length of. */
  href: string;
  /** What a person needs to see the queue: the menu item's own rule. */
  requires: CapabilityRequirement;
  source: HomeQueueSource;
  /** How the queue earns its tone (urgency is earned). */
  rule: HomeQueueToneRule;
  /** Where its oldest item and due time are read from, when its source records them. */
  age?: HomeQueueAgeKey;
  /** Items past their date carry a legal warning: the row and the menu show an icon. */
  legalDeadline?: true;
};

/**
 * Every menu badge that counts work, once. A queue is listed here exactly when the menu draws a
 * count for it, with the menu item's own capability. The tone rules live in `HOME_QUEUE_RULES`
 * (shared with the menu); a queue with no deadline and no target stays neutral. What the menu
 * counts and Home leaves out is named, with the reason, in `HOME_NAV_BADGES`, and a test checks
 * the two cover every badge key.
 */
export const HOME_QUEUES: readonly HomeQueueDefinition[] = [
  {
    id: "failed_payouts",
    label: "failed payouts",
    href: "/admin/payouts",
    requires: FINANCE_ACCESS,
    source: { from: "nav", key: "payoutsFailed" },
    rule: HOME_QUEUE_RULES.failed_payouts,
    age: "failed_payouts",
  },
  {
    id: "data_requests",
    label: "data requests due or overdue",
    href: "/admin/compliance/data-requests",
    requires: DATA_REQUESTS_MANAGE_ACCESS,
    source: { from: "dataRequests" },
    rule: HOME_QUEUE_RULES.data_requests,
    legalDeadline: true,
  },
  {
    id: "disputes",
    label: "disputes open",
    href: "/admin/disputes",
    requires: FINANCE_ACCESS,
    source: { from: "nav", key: "disputesOpen" },
    rule: HOME_QUEUE_RULES.disputes,
    age: "disputes",
  },
  {
    id: "manual_review",
    label: "payments waiting for manual review",
    href: adminRoutes.payments.manualReview(),
    requires: FINANCE_ACCESS,
    source: { from: "nav", key: "manualReviewCount" },
    rule: HOME_QUEUE_RULES.manual_review,
    age: "manual_review",
  },
  {
    id: "aml",
    label: "AML screenings waiting for review",
    href: adminRoutes.aml.list(),
    requires: AML_REVIEW_ACCESS,
    source: { from: "nav", key: "amlScreeningsPending" },
    rule: HOME_QUEUE_RULES.aml,
  },
  {
    id: "source_of_funds",
    label: "source of funds cases waiting",
    href: adminRoutes.sourceOfFunds.list(),
    requires: AML_REVIEW_ACCESS,
    source: { from: "nav", key: "sourceOfFundsPending" },
    rule: HOME_QUEUE_RULES.source_of_funds,
  },
  {
    id: "submissions",
    label: "submissions under review",
    href: "/admin/submissions",
    requires: SUBMISSIONS_READ_ACCESS,
    source: { from: "nav", key: "submissionsPending" },
    rule: HOME_QUEUE_RULES.submissions,
    age: "submissions",
  },
  {
    id: "condition_reports",
    label: "condition reports to do",
    href: adminRoutes.conditionReports.list(),
    requires: CONDITION_REPORTS_READ_ACCESS,
    source: { from: "nav", key: "conditionReportsPending" },
    rule: HOME_QUEUE_RULES.condition_reports,
    age: "condition_reports",
  },
  {
    id: "telephone_bookings",
    label: "telephone bookings to confirm",
    href: "/admin/saleroom",
    requires: SALEROOM_ACCESS,
    source: { from: "nav", key: "telephoneBookingsPending" },
    rule: HOME_QUEUE_RULES.telephone_bookings,
    age: "telephone_bookings",
  },
  {
    id: "lot_fulfilment",
    label: "lots to fulfil",
    href: adminRoutes.lotFulfilment.list(),
    requires: LOT_FULFILMENT_ACCESS,
    source: { from: "nav", key: "lotFulfilmentPending" },
    rule: HOME_QUEUE_RULES.lot_fulfilment,
  },
  {
    id: "deliveries",
    label: "buyers waiting for a delivery price",
    href: "/admin/deliveries",
    requires: DELIVERIES_READ_ACCESS,
    source: { from: "deliveries" },
    rule: HOME_QUEUE_RULES.deliveries,
  },
  {
    id: "collections",
    label: "collections today",
    href: "/admin/collections",
    requires: COLLECTIONS_READ_ACCESS,
    source: { from: "nav", key: "collectionsToHandOver" },
    rule: HOME_QUEUE_RULES.collections,
  },
  {
    id: "withdrawals",
    label: "lot withdrawals to review",
    href: adminRoutes.lots.list(),
    requires: LOTS_READ_ACCESS,
    source: { from: "nav", key: "withdrawalsPending" },
    rule: HOME_QUEUE_RULES.withdrawals,
  },
  {
    id: "onboarding_issues",
    label: "onboarding issues",
    href: adminRoutes.onboardingIssues(),
    requires: ONBOARDING_QUEUES_ACCESS,
    source: { from: "nav", key: "onboardingIssuesTotal" },
    rule: HOME_QUEUE_RULES.onboarding_issues,
  },
  {
    id: "purchase_problems",
    label: "purchase problems nobody has taken on",
    href: adminRoutes.purchaseProblems.list(),
    requires: PURCHASE_PROBLEMS_ACCESS,
    source: { from: "purchaseProblems" },
    rule: HOME_QUEUE_RULES.purchase_problems,
  },
  {
    id: "stripe_requirements",
    label: "accounts with Stripe requirements due",
    href: "/admin/legal-entities",
    requires: LEGAL_ENTITY_BROWSE_ACCESS,
    source: { from: "nav", key: "legalEntityStripeRequirementsCount" },
    rule: HOME_QUEUE_RULES.stripe_requirements,
  },
  {
    id: "failed_jobs",
    label: "failed jobs waiting for review",
    href: "/admin/failed-jobs",
    requires: FAILED_JOBS_ANY_SOURCE_READ_ACCESS,
    source: { from: "nav", key: "failedJobsNeedsReview" },
    rule: HOME_QUEUE_RULES.failed_jobs,
  },
  {
    id: "artists",
    label: "artists waiting for review",
    href: "/admin/artists",
    requires: ARTISTS_ACCESS,
    source: { from: "nav", key: "artistsPending" },
    rule: HOME_QUEUE_RULES.artists,
  },
  {
    id: "inbox",
    label: "client messages waiting for you",
    href: "/admin/inbox",
    requires: CONSIGNMENT_INBOX_READ_ACCESS,
    source: { from: "inbox" },
    rule: HOME_QUEUE_RULES.inbox,
  },
  {
    id: "enquiries",
    label: "new enquiries waiting",
    href: "/admin/enquiries",
    requires: ENQUIRIES_ACCESS,
    source: { from: "enquiries" },
    rule: HOME_QUEUE_RULES.enquiries,
  },
  {
    id: "private_sales",
    label: "private sales waiting for the register",
    href: adminRoutes.privateSales.needsAttention(),
    requires: PRIVATE_SALE_DEALS_READ_ACCESS,
    source: { from: "privateSales" },
    rule: HOME_QUEUE_RULES.private_sales,
  },
];
