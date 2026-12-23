import {
  ADMIN_HOME_METRICS_ACCESS,
  ADMIN_HOME_SUMMARY_ACCESS,
  AML_REVIEW_ACCESS,
  CONSIGNMENT_INBOX_READ_ACCESS,
  type CapabilityRequirement,
  FINANCE_ACCESS,
  LOTS_ACCESS,
  LOT_FULFILMENT_ACCESS,
  SALEROOM_ACCESS,
  SALES_ACCESS,
  type UserStaffRole,
  readOrWrite,
} from "@auction/types";
import {
  HOME_CHART_DEFINITIONS,
  type HomeChartId,
  type HomeKpiDefinition,
  type HomeKpiId,
  homeKpiDefinition,
} from "@auction/validators";

/**
 * Everything Home knows about its blocks, KPIs and charts, in one place (H22). The KPI ids, units,
 * kinds and capabilities come from the metrics contract the API also reads; this file adds only
 * what the page needs on top: the words, the order of the blocks and each role's header action.
 * Capabilities are named here and nowhere else in the Home model.
 */

// ---------------------------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------------------------

export const HOME_BLOCK_IDS = [
  "liveStrip",
  "kpiBand",
  "chartsRow",
  "needsYou",
  "assigned",
  "today",
  "sales",
] as const;
export type HomeBlockId = (typeof HOME_BLOCK_IDS)[number];

export type HomeBlockDefinition = {
  id: HomeBlockId;
  label: string;
  /** What a person needs to be given the block at all; without it the block is absent. */
  requires: CapabilityRequirement;
};

export const HOME_BLOCK_DEFINITIONS: Readonly<Record<HomeBlockId, HomeBlockDefinition>> = {
  liveStrip: { id: "liveStrip", label: "Live now", requires: ADMIN_HOME_SUMMARY_ACCESS },
  kpiBand: { id: "kpiBand", label: "Performance", requires: ADMIN_HOME_METRICS_ACCESS },
  chartsRow: { id: "chartsRow", label: "Charts", requires: ADMIN_HOME_METRICS_ACCESS },
  needsYou: { id: "needsYou", label: "Needs you", requires: ADMIN_HOME_SUMMARY_ACCESS },
  assigned: { id: "assigned", label: "Assigned to you", requires: ADMIN_HOME_SUMMARY_ACCESS },
  today: { id: "today", label: "Today", requires: ADMIN_HOME_SUMMARY_ACCESS },
  sales: { id: "sales", label: "Sales", requires: ADMIN_HOME_SUMMARY_ACCESS },
};

/** H6: live strip, KPIs, charts, then the work. */
export const HOME_BLOCK_ORDER: readonly HomeBlockId[] = [
  "liveStrip",
  "kpiBand",
  "chartsRow",
  "needsYou",
  "assigned",
  "today",
  "sales",
];

/** The clerk's order puts Today straight after the KPIs, for someone who holds only that role. */
export const HOME_CLERK_BLOCK_ORDER: readonly HomeBlockId[] = [
  "liveStrip",
  "kpiBand",
  "today",
  "chartsRow",
  "needsYou",
  "assigned",
  "sales",
];

/** Who sees the full Live now strip with Open console; everyone else gets one quiet line (H7). */
export const HOME_LIVE_STRIP_FULL_ACCESS: CapabilityRequirement = SALEROOM_ACCESS;

/** Money, in any block, needs this (H10). */
export const HOME_MONEY_ACCESS: CapabilityRequirement = FINANCE_ACCESS;

// ---------------------------------------------------------------------------------------------
// KPIs
// ---------------------------------------------------------------------------------------------

/** Every KPI's name. A `Record` over the contract's ids, so a new KPI cannot ship without one. */
export const HOME_KPI_LABELS: Readonly<Record<HomeKpiId, string>> = {
  hammer_total: "Hammer total",
  lots_sold: "Lots sold",
  sell_through: "Sell-through",
  unpaid_over_7_days: "Unpaid over 7 days",
  unpaid_invoices_over_7_days: "Unpaid over 7 days",
  payouts_due: "Payouts due",
  payouts_due_count: "Payouts due",
  cash_in: "Collected",
  consignments_received: "Consignments received",
  lots_tonight: "Lots tonight",
  to_dispatch: "To dispatch",
  days_to_clear: "Days to clear",
  bidders_approved: "Bidders approved",
  bids_per_lot: "Bids per lot",
  registrations_approved: "Registrations approved",
  bidders_registered: "Bidders registered",
  telephone_lines: "Telephone lines",
  absentee_bids: "Absentee bids",
  lots_published: "Lots published",
  days_to_decide: "Days to decide",
  messages_answered: "Messages answered",
  reply_time: "Reply time",
  onboarding_issues: "Onboarding issues",
  refunded: "Refunded",
  collections_today: "Collections today",
  delivered: "Delivered",
  sale_to_delivered: "Sale to delivered",
  source_of_funds_open: "Source of funds open",
  aml_matches: "AML matches",
  data_requests_open: "Data requests open",
};

export type HomeKpiEntry = {
  id: HomeKpiId;
  label: string;
  definition: HomeKpiDefinition;
  /** Carries an amount: only ever given to someone with `finance.read` (H10). */
  money: boolean;
  /** A balance as of now: the tile says "now" (H8). */
  now: boolean;
};

export function homeKpiEntry(id: HomeKpiId): HomeKpiEntry {
  const definition = homeKpiDefinition(id);
  return {
    id,
    label: HOME_KPI_LABELS[id],
    definition,
    money: definition.unit === "pence",
    now: definition.kind === "balance",
  };
}

// ---------------------------------------------------------------------------------------------
// Charts
// ---------------------------------------------------------------------------------------------

export const HOME_CHART_LABELS: Readonly<Record<HomeChartId, string>> = {
  salesPerformance: "Sales performance",
  salesColumns: "Hammer per sale, last 8 closed",
  sellThroughByDepartment: "Sell-through and bidding by department",
  moneyPipeline: "Money pipeline",
  cashInOut: "Cash in and out",
  unpaidInvoicesByAge: "Unpaid invoices by age",
  sellThroughBySale: "Sell-through by sale",
  consignmentsFunnel: "Consignments funnel",
  tonightBidding: "Where tonight's bidding is",
  registrations: "Registrations and approvals",
  dispatch: "Dispatch and collection by day",
  waitingByAge: "Waiting by age",
  caseFlow: "Cases opened and closed",
  openCasesByAge: "Open cases by age",
};

export type HomeChartEntry = {
  id: HomeChartId;
  label: string;
  requires: CapabilityRequirement;
  money: boolean;
};

const CHART_DEFINITION_BY_ID = new Map(HOME_CHART_DEFINITIONS.map((d) => [d.id, d]));

export function homeChartEntry(id: HomeChartId): HomeChartEntry {
  const definition = CHART_DEFINITION_BY_ID.get(id);
  if (!definition) throw new Error(`Unknown home chart "${id}"`);
  return {
    id,
    label: HOME_CHART_LABELS[id],
    requires: definition.requires,
    money: definition.money,
  };
}

// ---------------------------------------------------------------------------------------------
// Header action: one per role (H21)
// ---------------------------------------------------------------------------------------------

export type HomeHeaderActionDefinition = {
  id: "new-sale" | "new-lot" | "open-inbox" | "review-payments" | "open-fulfilment" | "review-sof";
  label: string;
  href: string;
  /** The action is offered only to someone who may use where it goes. */
  requires: CapabilityRequirement;
};

const NEW_SALE: HomeHeaderActionDefinition = {
  id: "new-sale",
  label: "New sale",
  href: "/admin/sales/new",
  requires: SALES_ACCESS,
};

/** Roles with no entry (the clerk, whose console is in the strip, and Read-only) get no action. */
export const HOME_HEADER_ACTIONS: Readonly<
  Partial<Record<UserStaffRole, HomeHeaderActionDefinition>>
> = {
  administrator: NEW_SALE,
  sales_manager: NEW_SALE,
  specialist: {
    id: "new-lot",
    label: "New lot",
    href: "/admin/lots/new",
    requires: LOTS_ACCESS,
  },
  cataloguer: {
    id: "new-lot",
    label: "New lot",
    href: "/admin/lots/new",
    requires: LOTS_ACCESS,
  },
  client_services: {
    id: "open-inbox",
    label: "Open inbox",
    href: "/admin/inbox",
    requires: CONSIGNMENT_INBOX_READ_ACCESS,
  },
  finance: {
    id: "review-payments",
    label: "Review payments",
    href: "/admin/payments",
    requires: FINANCE_ACCESS,
  },
  fulfilment: {
    id: "open-fulfilment",
    label: "Open fulfilment",
    href: "/admin/lot-fulfilment",
    requires: readOrWrite(LOT_FULFILMENT_ACCESS),
  },
  compliance: {
    id: "review-sof",
    label: "Review source of funds",
    href: "/admin/compliance/source-of-funds",
    requires: AML_REVIEW_ACCESS,
  },
};
