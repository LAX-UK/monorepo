import { adminRoutes } from "@auction/types";
import type { HomeQueueId } from "@auction/validators";

/**
 * What a queue is called and where it opens, for a queue whose count could not be read. The
 * summary answers such a queue with only its id (a count it does not have is absent, never 0), but
 * the row still has to say what it is and link to its list, so the words and the links are here.
 * They mirror the API's queue definitions, which the web does not import; a test keeps this table
 * complete for every queue id.
 */
export const NEEDS_YOU_QUEUE_FALLBACK: Readonly<
  Record<HomeQueueId, { label: string; href: string }>
> = {
  failed_payouts: { label: "failed payouts", href: "/admin/payouts" },
  data_requests: { label: "data requests due or overdue", href: "/admin/compliance/data-requests" },
  disputes: { label: "disputes open", href: "/admin/disputes" },
  manual_review: {
    label: "payments waiting for manual review",
    href: adminRoutes.payments.manualReview(),
  },
  aml: { label: "AML screenings waiting for review", href: adminRoutes.aml.list() },
  source_of_funds: {
    label: "source of funds cases waiting",
    href: adminRoutes.sourceOfFunds.list(),
  },
  submissions: { label: "submissions under review", href: "/admin/submissions" },
  condition_reports: {
    label: "condition reports to do",
    href: adminRoutes.conditionReports.list(),
  },
  telephone_bookings: { label: "telephone bookings to confirm", href: "/admin/saleroom" },
  lot_fulfilment: { label: "lots to fulfil", href: adminRoutes.lotFulfilment.list() },
  deliveries: { label: "buyers waiting for a delivery price", href: "/admin/deliveries" },
  collections: { label: "collections today", href: "/admin/collections" },
  withdrawals: { label: "lot withdrawals to review", href: adminRoutes.lots.list() },
  onboarding_issues: { label: "onboarding issues", href: adminRoutes.onboardingIssues() },
  purchase_problems: {
    label: "purchase problems nobody has taken on",
    href: adminRoutes.purchaseProblems.list(),
  },
  stripe_requirements: {
    label: "accounts with Stripe requirements due",
    href: "/admin/legal-entities",
  },
  failed_jobs: { label: "failed jobs waiting for review", href: "/admin/failed-jobs" },
  artists: { label: "artists waiting for review", href: "/admin/artists" },
  inbox: { label: "client messages waiting for you", href: "/admin/inbox" },
  enquiries: { label: "new enquiries waiting", href: "/admin/enquiries" },
  private_sales: {
    label: "private sales waiting for the register",
    href: adminRoutes.privateSales.needsAttention(),
  },
};
