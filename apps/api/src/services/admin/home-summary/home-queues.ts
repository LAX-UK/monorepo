import type { HomeQueueAgeKey } from "@auction/persistence/interfaces";
import {
  AML_REVIEW_ACCESS,
  ARTISTS_ACCESS,
  COLLECTIONS_READ_ACCESS,
  CONDITION_REPORTS_READ_ACCESS,
  type CapabilityRequirement,
  DATA_REQUESTS_MANAGE_ACCESS,
  DELIVERIES_READ_ACCESS,
  FAILED_JOBS_ANY_SOURCE_READ_ACCESS,
  FINANCE_ACCESS,
  LEGAL_ENTITY_BROWSE_ACCESS,
  LOTS_READ_ACCESS,
  LOT_FULFILMENT_ACCESS,
  ONBOARDING_QUEUES_ACCESS,
  PURCHASE_PROBLEMS_ACCESS,
  SALEROOM_ACCESS,
  SUBMISSIONS_READ_ACCESS,
  adminRoutes,
} from "@auction/types";
import type { HomeQueueToneRule } from "@auction/validators";
import type { AdminNavCounts } from "../admin-nav-counts.service.js";

const HOUR = 60;

/** Where a queue's number comes from: the same counters the menu badges are drawn from. */
export type HomeQueueSource =
  | { from: "nav"; key: keyof AdminNavCounts }
  | { from: "dataRequests" }
  | { from: "deliveries" }
  | { from: "purchaseProblems" };

export type HomeQueueDefinition = {
  /** One id per menu badge. */
  id: string;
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
 * count for it, with the menu item's own capability. Targets are our own (the work-item SLAs);
 * a queue with no deadline and no target stays neutral.
 */
export const HOME_QUEUES: readonly HomeQueueDefinition[] = [
  {
    id: "failed_payouts",
    label: "failed payouts",
    href: "/admin/payouts",
    requires: FINANCE_ACCESS,
    source: { from: "nav", key: "payoutsFailed" },
    rule: { kind: "failed" },
    age: "failed_payouts",
  },
  {
    id: "data_requests",
    label: "data requests due or overdue",
    href: "/admin/compliance/data-requests",
    requires: DATA_REQUESTS_MANAGE_ACCESS,
    source: { from: "dataRequests" },
    rule: { kind: "deadline" },
    legalDeadline: true,
  },
  {
    id: "disputes",
    label: "disputes open",
    href: "/admin/disputes",
    requires: FINANCE_ACCESS,
    source: { from: "nav", key: "disputesOpen" },
    rule: { kind: "deadline" },
    age: "disputes",
  },
  {
    id: "manual_review",
    label: "payments waiting for manual review",
    href: adminRoutes.payments.manualReview(),
    requires: FINANCE_ACCESS,
    source: { from: "nav", key: "manualReviewCount" },
    rule: { kind: "target", targetMinutes: 48 * HOUR },
    age: "manual_review",
  },
  {
    id: "aml",
    label: "AML screenings waiting for review",
    href: adminRoutes.aml.list(),
    requires: AML_REVIEW_ACCESS,
    source: { from: "nav", key: "amlScreeningsPending" },
    rule: { kind: "neutral" },
  },
  {
    id: "source_of_funds",
    label: "source of funds cases waiting",
    href: adminRoutes.sourceOfFunds.list(),
    requires: AML_REVIEW_ACCESS,
    source: { from: "nav", key: "sourceOfFundsPending" },
    rule: { kind: "neutral" },
  },
  {
    id: "submissions",
    label: "submissions under review",
    href: "/admin/submissions",
    requires: SUBMISSIONS_READ_ACCESS,
    source: { from: "nav", key: "submissionsPending" },
    rule: { kind: "target", targetMinutes: 72 * HOUR },
    age: "submissions",
  },
  {
    id: "condition_reports",
    label: "condition reports to do",
    href: adminRoutes.conditionReports.list(),
    requires: CONDITION_REPORTS_READ_ACCESS,
    source: { from: "nav", key: "conditionReportsPending" },
    rule: { kind: "target", targetMinutes: 48 * HOUR },
    age: "condition_reports",
  },
  {
    id: "telephone_bookings",
    label: "telephone bookings to confirm",
    href: "/admin/saleroom",
    requires: SALEROOM_ACCESS,
    source: { from: "nav", key: "telephoneBookingsPending" },
    rule: { kind: "target", targetMinutes: 24 * HOUR },
    age: "telephone_bookings",
  },
  {
    id: "lot_fulfilment",
    label: "lots to fulfil",
    href: adminRoutes.lotFulfilment.list(),
    requires: LOT_FULFILMENT_ACCESS,
    source: { from: "nav", key: "lotFulfilmentPending" },
    rule: { kind: "neutral" },
  },
  {
    id: "deliveries",
    label: "buyers waiting for a delivery price",
    href: "/admin/deliveries",
    requires: DELIVERIES_READ_ACCESS,
    source: { from: "deliveries" },
    rule: { kind: "neutral" },
  },
  {
    id: "collections",
    label: "collections today",
    href: "/admin/collections",
    requires: COLLECTIONS_READ_ACCESS,
    source: { from: "nav", key: "collectionsToHandOver" },
    rule: { kind: "neutral" },
  },
  {
    id: "withdrawals",
    label: "lot withdrawals to review",
    href: adminRoutes.lots.list(),
    requires: LOTS_READ_ACCESS,
    source: { from: "nav", key: "withdrawalsPending" },
    rule: { kind: "neutral" },
  },
  {
    id: "onboarding_issues",
    label: "onboarding issues",
    href: adminRoutes.onboardingIssues(),
    requires: ONBOARDING_QUEUES_ACCESS,
    source: { from: "nav", key: "onboardingIssuesTotal" },
    rule: { kind: "neutral" },
  },
  {
    id: "purchase_problems",
    label: "purchase problems nobody has taken on",
    href: adminRoutes.purchaseProblems.list(),
    requires: PURCHASE_PROBLEMS_ACCESS,
    source: { from: "purchaseProblems" },
    rule: { kind: "neutral" },
  },
  {
    id: "stripe_requirements",
    label: "accounts with Stripe requirements due",
    href: "/admin/legal-entities",
    requires: LEGAL_ENTITY_BROWSE_ACCESS,
    source: { from: "nav", key: "legalEntityStripeRequirementsCount" },
    rule: { kind: "neutral" },
  },
  {
    id: "failed_jobs",
    label: "failed jobs waiting for review",
    href: "/admin/failed-jobs",
    requires: FAILED_JOBS_ANY_SOURCE_READ_ACCESS,
    source: { from: "nav", key: "failedJobsNeedsReview" },
    rule: { kind: "neutral" },
  },
  {
    id: "artists",
    label: "artists waiting for review",
    href: "/admin/artists",
    requires: ARTISTS_ACCESS,
    source: { from: "nav", key: "artistsPending" },
    rule: { kind: "neutral" },
  },
];
