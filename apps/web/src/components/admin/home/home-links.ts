import type { HomeUrlState } from "@/lib/admin/home/home-url-state";
import type { HomeKpiId } from "@auction/validators";

// ---------------------------------------------------------------------------------------------
// KPI and chart targets: where each figure on the KPI band and the charts leads
// ---------------------------------------------------------------------------------------------

/**
 * Where each Home figure leads: the list behind the number. Kept in one place so a list that
 * gains a filter is changed here and nowhere else.
 */
const KPI_LIST: Readonly<Record<HomeKpiId, string>> = {
  hammer_total: "/admin/sales",
  lots_sold: "/admin/lots",
  sell_through: "/admin/lots",
  unpaid_over_7_days: "/admin/payments",
  unpaid_invoices_over_7_days: "/admin/payments",
  payouts_due: "/admin/payouts",
  payouts_due_count: "/admin/payouts",
  cash_in: "/admin/payments",
  consignments_received: "/admin/submissions",
  lots_tonight: "/admin/saleroom",
  to_dispatch: "/admin/lot-fulfilment",
  days_to_clear: "/admin/compliance/source-of-funds",
  bidders_approved: "/admin/clients",
  bids_per_lot: "/admin/lots",
  registrations_approved: "/admin/clients",
  bidders_registered: "/admin/clients",
  telephone_lines: "/admin/saleroom",
  absentee_bids: "/admin/saleroom",
  lots_published: "/admin/lots",
  days_to_decide: "/admin/submissions",
  messages_answered: "/admin/inbox",
  reply_time: "/admin/inbox",
  onboarding_issues: "/admin/onboarding-issues",
  refunded: "/admin/payments",
  collections_today: "/admin/lot-fulfilment",
  delivered: "/admin/lot-fulfilment",
  sale_to_delivered: "/admin/lot-fulfilment",
  source_of_funds_open: "/admin/compliance/source-of-funds",
  aml_matches: "/admin/compliance/aml",
  data_requests_open: "/admin/compliance/data-requests",
};

export function homeKpiHref(id: HomeKpiId): string {
  return KPI_LIST[id];
}

/** Lots filtered to a department and the period the page is showing. */
export function homeLotsHref(department: string, state: Pick<HomeUrlState, "period">): string {
  const query = new URLSearchParams({ dept: department, period: state.period });
  return `/admin/lots?${query}`;
}

/** The list behind a row of a chart that is not a department row. */
export const HOME_CHART_LISTS = {
  invoiced: "/admin/payments",
  paid: "/admin/payments",
  unpaid: "/admin/payments",
  owed: "/admin/payouts",
  paidOut: "/admin/payouts",
  due: "/admin/payouts",
} as const satisfies Record<string, string>;

export type HomeChartLink = keyof typeof HOME_CHART_LISTS;
// End of the KPI and chart targets.
