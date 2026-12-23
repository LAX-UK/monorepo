import { DEPARTMENTS } from "@auction/domain";
import {
  ADMIN_DASHBOARD_ACCESS,
  AML_REVIEW_ACCESS,
  type CapabilityRequirement,
  DATA_REQUESTS_MANAGE_ACCESS,
  FINANCE_ACCESS,
  LOT_FULFILMENT_ACCESS,
  MARKETING_ENQUIRIES_ACCESS,
  SALEROOM_ACCESS,
  SUBMISSIONS_READ_ACCESS,
  type StaffRoles,
  type UserStaffRole,
  normalizeStaffRoles,
  readOrWrite,
  userHasAccessTo,
} from "@auction/types";
import { z } from "zod";

/**
 * The numbers behind the Bid admin home: `GET /admin/home/metrics`.
 *
 * Every figure is a plain integer and nothing is formatted here. Money is whole pence and only
 * ever sits in a field whose name ends in `Pence`; a caller without `finance.read` never receives
 * one (the field is absent, not zero). Rates are basis points (4,812 is 48.12%), days are tenths
 * of a day, ratios (bids per lot) are hundredths, and a figure that could not be worked out is
 * `null`, never 0. A KPI whose data does not exist yet is registered with `notYetAvailable` and
 * always carries `null`.
 */

// ---------------------------------------------------------------------------------------------
// Request
// ---------------------------------------------------------------------------------------------

export const HOME_METRICS_PERIODS = ["7d", "30d", "90d", "sale"] as const;
export type HomeMetricsPeriod = (typeof HOME_METRICS_PERIODS)[number];
export const DEFAULT_HOME_METRICS_PERIOD: HomeMetricsPeriod = "30d";

/** The fourteen departments from the one registry, in its order; "all" is every department. */
export const HOME_DEPARTMENT_SLUGS: readonly string[] = DEPARTMENTS.map((d) => d.slug);
export const HOME_ALL_DEPARTMENTS = "all" as const;

export const homeMetricsDepartmentSchema = z
  .string()
  .refine((v) => v === HOME_ALL_DEPARTMENTS || HOME_DEPARTMENT_SLUGS.includes(v), {
    message: "dept must be all or one of the departments",
  });

export const homeMetricsQuerySchema = z.object({
  period: z.enum(HOME_METRICS_PERIODS).default(DEFAULT_HOME_METRICS_PERIOD),
  dept: homeMetricsDepartmentSchema.default(HOME_ALL_DEPARTMENTS),
});
export type HomeMetricsQuery = z.infer<typeof homeMetricsQuerySchema>;

/** Day buckets are London calendar days (GMT or BST), whatever the server's own zone. */
export const HOME_METRICS_TIME_ZONE = "Europe/London";

// ---------------------------------------------------------------------------------------------
// Registry: every KPI and chart, once, with the capability it needs
// ---------------------------------------------------------------------------------------------

export const HOME_KPI_UNITS = ["count", "rate", "pence", "days", "ratio"] as const;
export type HomeKpiUnit = (typeof HOME_KPI_UNITS)[number];

/** A flow is counted over the period; a balance is how much there is now. */
export const HOME_KPI_KINDS = ["flow", "balance"] as const;
export type HomeKpiKind = (typeof HOME_KPI_KINDS)[number];

export type HomeKpiDefinition = {
  id: string;
  kind: HomeKpiKind;
  unit: HomeKpiUnit;
  /** Is a rise good news? Only the client decides how to colour it. */
  riseIsGood: boolean;
  /** What a person needs to be given this figure; money needs `finance.read`. */
  requires: CapabilityRequirement;
  /** `tonight` figures ignore the period switch and cover today in London. */
  window: "period" | "tonight" | "now";
  /** In By sale, flows that belong to a sale compare sales; the rest stay on the last 30 days. */
  saleScoped: boolean;
  /** The count that stands in for a money figure when the caller has no `finance.read`. */
  countFallback?: string;
  /** Does this figure follow the department filter? */
  departmentScoped: boolean;
  /** Series are running totals only where adding the buckets gives the period's total. */
  aggregate: "sum" | "ratio" | "mean" | "balance";
  /** True while nothing records this figure yet: it is shown, always as `null`, and the page draws "—". */
  notYetAvailable?: true;
};

const defineKpis = <const T extends readonly HomeKpiDefinition[]>(defs: T) => defs;

const READ_LOTS = ADMIN_DASHBOARD_ACCESS;

export const HOME_KPI_DEFINITIONS = defineKpis([
  {
    id: "hammer_total",
    kind: "flow",
    unit: "pence",
    riseIsGood: true,
    requires: FINANCE_ACCESS,
    window: "period",
    saleScoped: true,
    countFallback: "lots_sold",
    departmentScoped: true,
    aggregate: "sum",
  },
  {
    id: "lots_sold",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: READ_LOTS,
    window: "period",
    saleScoped: true,
    departmentScoped: true,
    aggregate: "sum",
  },
  {
    id: "sell_through",
    kind: "flow",
    unit: "rate",
    riseIsGood: true,
    requires: READ_LOTS,
    window: "period",
    saleScoped: true,
    departmentScoped: true,
    aggregate: "ratio",
  },
  {
    id: "unpaid_over_7_days",
    kind: "balance",
    unit: "pence",
    riseIsGood: false,
    requires: FINANCE_ACCESS,
    window: "now",
    saleScoped: false,
    countFallback: "unpaid_invoices_over_7_days",
    departmentScoped: false,
    aggregate: "balance",
  },
  {
    id: "unpaid_invoices_over_7_days",
    kind: "balance",
    unit: "count",
    riseIsGood: false,
    requires: READ_LOTS,
    window: "now",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "balance",
  },
  {
    id: "payouts_due",
    kind: "balance",
    unit: "pence",
    riseIsGood: false,
    requires: FINANCE_ACCESS,
    window: "now",
    saleScoped: false,
    countFallback: "payouts_due_count",
    departmentScoped: false,
    aggregate: "balance",
  },
  {
    id: "payouts_due_count",
    kind: "balance",
    unit: "count",
    riseIsGood: false,
    requires: READ_LOTS,
    window: "now",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "balance",
  },
  {
    id: "cash_in",
    kind: "flow",
    unit: "pence",
    riseIsGood: true,
    requires: FINANCE_ACCESS,
    window: "period",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "sum",
  },
  {
    id: "consignments_received",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: SUBMISSIONS_READ_ACCESS,
    window: "period",
    saleScoped: false,
    departmentScoped: true,
    aggregate: "sum",
  },
  {
    id: "lots_tonight",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: readOrWrite(SALEROOM_ACCESS),
    window: "tonight",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "sum",
  },
  {
    id: "to_dispatch",
    kind: "balance",
    unit: "count",
    riseIsGood: false,
    requires: readOrWrite(LOT_FULFILMENT_ACCESS),
    window: "now",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "balance",
  },
  {
    id: "days_to_clear",
    kind: "flow",
    unit: "days",
    riseIsGood: false,
    requires: readOrWrite(AML_REVIEW_ACCESS),
    window: "period",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "mean",
  },
  {
    id: "bidders_approved",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: READ_LOTS,
    window: "period",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "sum",
  },
  {
    id: "bids_per_lot",
    kind: "flow",
    unit: "ratio",
    riseIsGood: true,
    requires: READ_LOTS,
    window: "period",
    saleScoped: true,
    departmentScoped: true,
    aggregate: "ratio",
  },
  {
    id: "registrations_approved",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: READ_LOTS,
    window: "period",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "sum",
  },
  {
    id: "bidders_registered",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: readOrWrite(SALEROOM_ACCESS),
    window: "tonight",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "sum",
  },
  {
    id: "telephone_lines",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: readOrWrite(SALEROOM_ACCESS),
    window: "tonight",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "sum",
  },
  {
    id: "absentee_bids",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: readOrWrite(SALEROOM_ACCESS),
    window: "tonight",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "sum",
  },
  {
    id: "lots_published",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: READ_LOTS,
    window: "period",
    saleScoped: false,
    departmentScoped: true,
    aggregate: "sum",
    notYetAvailable: true,
  },
  {
    id: "days_to_decide",
    kind: "flow",
    unit: "days",
    riseIsGood: false,
    requires: SUBMISSIONS_READ_ACCESS,
    window: "period",
    saleScoped: false,
    departmentScoped: true,
    aggregate: "mean",
  },
  {
    id: "messages_answered",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: MARKETING_ENQUIRIES_ACCESS,
    window: "period",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "sum",
  },
  {
    id: "reply_time",
    kind: "flow",
    unit: "days",
    riseIsGood: false,
    requires: MARKETING_ENQUIRIES_ACCESS,
    window: "period",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "mean",
    notYetAvailable: true,
  },
  {
    id: "onboarding_issues",
    kind: "balance",
    unit: "count",
    riseIsGood: false,
    requires: MARKETING_ENQUIRIES_ACCESS,
    window: "now",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "balance",
    notYetAvailable: true,
  },
  {
    id: "refunded",
    kind: "flow",
    unit: "pence",
    riseIsGood: false,
    requires: FINANCE_ACCESS,
    window: "period",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "sum",
  },
  {
    id: "collections_today",
    kind: "balance",
    unit: "count",
    riseIsGood: true,
    requires: readOrWrite(LOT_FULFILMENT_ACCESS),
    window: "now",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "balance",
  },
  {
    id: "delivered",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: readOrWrite(LOT_FULFILMENT_ACCESS),
    window: "period",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "sum",
  },
  {
    id: "sale_to_delivered",
    kind: "flow",
    unit: "days",
    riseIsGood: false,
    requires: readOrWrite(LOT_FULFILMENT_ACCESS),
    window: "period",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "mean",
  },
  {
    id: "source_of_funds_open",
    kind: "balance",
    unit: "count",
    riseIsGood: false,
    requires: readOrWrite(AML_REVIEW_ACCESS),
    window: "now",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "balance",
  },
  {
    id: "aml_matches",
    kind: "balance",
    unit: "count",
    riseIsGood: false,
    requires: readOrWrite(AML_REVIEW_ACCESS),
    window: "now",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "balance",
  },
  {
    id: "data_requests_open",
    kind: "balance",
    unit: "count",
    riseIsGood: false,
    requires: DATA_REQUESTS_MANAGE_ACCESS,
    window: "now",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "balance",
    notYetAvailable: true,
  },
] as const satisfies readonly HomeKpiDefinition[]);

type HomeKpiDefinitionLiteral = (typeof HOME_KPI_DEFINITIONS)[number];

export type HomeKpiId = HomeKpiDefinitionLiteral["id"];

/** The flow KPIs that have data: the server must hold a way to measure each of them. */
export type HomeFlowKpiId = Extract<
  Exclude<HomeKpiDefinitionLiteral, { notYetAvailable: true }>,
  { kind: "flow" }
>["id"];

/** The balance KPIs that have data. */
export type HomeBalanceKpiId = Extract<
  Exclude<HomeKpiDefinitionLiteral, { notYetAvailable: true }>,
  { kind: "balance" }
>["id"];

const KPI_BY_ID: ReadonlyMap<string, HomeKpiDefinition> = new Map(
  HOME_KPI_DEFINITIONS.map((d) => [d.id, d]),
);

export function homeKpiDefinition(id: string): HomeKpiDefinition {
  const def = KPI_BY_ID.get(id);
  if (!def) throw new Error(`Unknown home KPI "${id}"`);
  return def;
}

export const HOME_CHART_IDS = [
  "salesPerformance",
  "salesColumns",
  "sellThroughByDepartment",
  "moneyPipeline",
  "cashInOut",
  "unpaidInvoicesByAge",
  "sellThroughBySale",
  "consignmentsFunnel",
  "tonightBidding",
  "registrations",
  "dispatch",
  "waitingByAge",
  "caseFlow",
  "openCasesByAge",
] as const;
export type HomeChartId = (typeof HOME_CHART_IDS)[number];

export type HomeChartDefinition = {
  id: HomeChartId;
  requires: CapabilityRequirement;
  /** True when the chart carries amounts: it is left out for anyone without `finance.read`. */
  money: boolean;
};

export const HOME_CHART_DEFINITIONS: readonly HomeChartDefinition[] = [
  { id: "salesPerformance", requires: FINANCE_ACCESS, money: true },
  { id: "salesColumns", requires: FINANCE_ACCESS, money: true },
  { id: "sellThroughByDepartment", requires: READ_LOTS, money: false },
  { id: "moneyPipeline", requires: FINANCE_ACCESS, money: true },
  { id: "cashInOut", requires: FINANCE_ACCESS, money: true },
  { id: "unpaidInvoicesByAge", requires: FINANCE_ACCESS, money: true },
  { id: "sellThroughBySale", requires: READ_LOTS, money: false },
  { id: "consignmentsFunnel", requires: SUBMISSIONS_READ_ACCESS, money: false },
  { id: "tonightBidding", requires: readOrWrite(SALEROOM_ACCESS), money: false },
  { id: "registrations", requires: READ_LOTS, money: false },
  { id: "dispatch", requires: readOrWrite(LOT_FULFILMENT_ACCESS), money: false },
  { id: "waitingByAge", requires: readOrWrite(LOT_FULFILMENT_ACCESS), money: false },
  { id: "caseFlow", requires: readOrWrite(AML_REVIEW_ACCESS), money: false },
  { id: "openCasesByAge", requires: readOrWrite(AML_REVIEW_ACCESS), money: false },
];

const CHART_BY_ID: ReadonlyMap<string, HomeChartDefinition> = new Map(
  HOME_CHART_DEFINITIONS.map((d) => [d.id, d]),
);

export type HomeRoleSet = {
  kpis: readonly HomeKpiId[];
  /** Used instead of `kpis` when the person has no `finance.read` (Read-only's counts and rates). */
  withoutFinanceKpis?: readonly HomeKpiId[];
  charts: readonly HomeChartId[];
};

const ADMINISTRATOR_SET: HomeRoleSet = {
  kpis: ["hammer_total", "sell_through", "unpaid_over_7_days", "payouts_due"],
  charts: ["salesPerformance", "salesColumns", "sellThroughByDepartment", "moneyPipeline"],
};
const SPECIALIST_SET: HomeRoleSet = {
  kpis: ["consignments_received", "lots_published", "sell_through", "days_to_decide"],
  charts: ["sellThroughBySale", "consignmentsFunnel"],
};

/** The four figures and the charts each role gets, in the order they are shown. */
export const HOME_ROLE_SETS: Readonly<Record<UserStaffRole, HomeRoleSet>> = {
  administrator: ADMINISTRATOR_SET,
  sales_manager: {
    kpis: ["hammer_total", "sell_through", "bidders_approved", "bids_per_lot"],
    charts: ["salesPerformance", "salesColumns", "registrations", "sellThroughByDepartment"],
  },
  read_only: {
    ...ADMINISTRATOR_SET,
    withoutFinanceKpis: ["sell_through", "lots_sold", "bidders_approved", "bids_per_lot"],
  },
  specialist: SPECIALIST_SET,
  cataloguer: SPECIALIST_SET,
  finance: {
    kpis: ["cash_in", "unpaid_over_7_days", "payouts_due", "refunded"],
    charts: ["cashInOut", "moneyPipeline", "unpaidInvoicesByAge"],
  },
  saleroom_clerk: {
    kpis: ["lots_tonight", "bidders_registered", "telephone_lines", "absentee_bids"],
    charts: ["tonightBidding", "registrations"],
  },
  client_services: {
    kpis: ["messages_answered", "reply_time", "onboarding_issues", "registrations_approved"],
    charts: ["registrations"],
  },
  fulfilment: {
    kpis: ["to_dispatch", "collections_today", "delivered", "sale_to_delivered"],
    charts: ["dispatch", "waitingByAge"],
  },
  compliance: {
    kpis: ["source_of_funds_open", "aml_matches", "data_requests_open", "days_to_clear"],
    charts: ["caseFlow", "openCasesByAge"],
  },
};

export type HomeMetricsPlan = {
  roles: UserStaffRole[];
  /** Whether the caller holds `finance.read`: money fields are present only when true. */
  money: boolean;
  /** Per role, the KPI ids it is shown (after the money rule and each KPI's own capability). */
  roleKpis: { role: UserStaffRole; kpiIds: HomeKpiId[] }[];
  /** The union over roles, each KPI once, in role order. */
  kpiIds: HomeKpiId[];
  chartIds: HomeChartId[];
};

/**
 * What a person is shown, from their roles alone. Several roles give the union; a KPI or chart
 * they have no capability for is dropped, and a money KPI is swapped for its count when they
 * lack `finance.read`. Pure, so the route, the cache key and the tests all agree.
 */
export function planHomeMetrics(staffRoles: StaffRoles): HomeMetricsPlan {
  const roles = normalizeStaffRoles(staffRoles);
  const can = (req: CapabilityRequirement) => userHasAccessTo("staff", roles, req);
  const money = can(FINANCE_ACCESS);

  const roleKpis: HomeMetricsPlan["roleKpis"] = [];
  const kpiIds: HomeKpiId[] = [];
  const chartIds: HomeChartId[] = [];

  for (const role of roles) {
    const set = HOME_ROLE_SETS[role];
    const forRole: HomeKpiId[] = [];
    for (const id of !money && set.withoutFinanceKpis ? set.withoutFinanceKpis : set.kpis) {
      let def = homeKpiDefinition(id);
      if (def.unit === "pence" && !money) {
        if (!def.countFallback) continue;
        def = homeKpiDefinition(def.countFallback);
      }
      if (!can(def.requires)) continue;
      if (forRole.includes(def.id as HomeKpiId)) continue;
      forRole.push(def.id as HomeKpiId);
      if (!kpiIds.includes(def.id as HomeKpiId)) kpiIds.push(def.id as HomeKpiId);
    }
    roleKpis.push({ role, kpiIds: forRole });
    for (const chartId of set.charts) {
      const def = CHART_BY_ID.get(chartId);
      if (!def || (def.money && !money) || !can(def.requires)) continue;
      if (!chartIds.includes(chartId)) chartIds.push(chartId);
    }
  }
  return { roles, money, roleKpis, kpiIds, chartIds };
}
