import { DEPARTMENTS } from "@auction/domain";
import {
  ADMIN_DASHBOARD_ACCESS,
  AML_REVIEW_ACCESS,
  type CapabilityRequirement,
  FINANCE_ACCESS,
  LOT_FULFILMENT_ACCESS,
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
 * of a day, and a figure that could not be worked out is `null`, never 0.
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

export const HOME_KPI_UNITS = ["count", "rate", "pence", "days"] as const;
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
    id: "cash_out",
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
    id: "registrations",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: READ_LOTS,
    window: "period",
    saleScoped: true,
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
    id: "consignments_in_review",
    kind: "balance",
    unit: "count",
    riseIsGood: true,
    requires: SUBMISSIONS_READ_ACCESS,
    window: "now",
    saleScoped: false,
    departmentScoped: true,
    aggregate: "balance",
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
    id: "bids_tonight",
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
    id: "registrations_tonight",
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
    id: "bidders_tonight",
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
    id: "waiting_over_7_days",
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
    id: "days_to_dispatch",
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
    id: "dispatched",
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
    id: "open_cases",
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
    id: "cases_opened",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: readOrWrite(AML_REVIEW_ACCESS),
    window: "period",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "sum",
  },
  {
    id: "cases_closed",
    kind: "flow",
    unit: "count",
    riseIsGood: true,
    requires: readOrWrite(AML_REVIEW_ACCESS),
    window: "period",
    saleScoped: false,
    departmentScoped: false,
    aggregate: "sum",
  },
] as const satisfies readonly HomeKpiDefinition[]);

export type HomeKpiId = (typeof HOME_KPI_DEFINITIONS)[number]["id"];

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
  charts: readonly HomeChartId[];
};

const ADMINISTRATOR_SET: HomeRoleSet = {
  kpis: ["hammer_total", "sell_through", "unpaid_over_7_days", "payouts_due"],
  charts: ["salesPerformance", "salesColumns", "sellThroughByDepartment", "moneyPipeline"],
};
const SPECIALIST_SET: HomeRoleSet = {
  kpis: ["sell_through", "lots_sold", "consignments_received", "consignments_in_review"],
  charts: ["sellThroughBySale", "consignmentsFunnel"],
};

/** The four figures and the charts each role gets, in the order they are shown. */
export const HOME_ROLE_SETS: Readonly<Record<UserStaffRole, HomeRoleSet>> = {
  administrator: ADMINISTRATOR_SET,
  sales_manager: ADMINISTRATOR_SET,
  read_only: ADMINISTRATOR_SET,
  specialist: SPECIALIST_SET,
  cataloguer: SPECIALIST_SET,
  finance: {
    kpis: ["cash_in", "cash_out", "payouts_due", "unpaid_over_7_days"],
    charts: ["cashInOut", "moneyPipeline", "unpaidInvoicesByAge"],
  },
  saleroom_clerk: {
    kpis: ["lots_tonight", "bids_tonight", "registrations_tonight", "bidders_tonight"],
    charts: ["tonightBidding", "registrations"],
  },
  client_services: {
    kpis: ["registrations", "sell_through", "consignments_received", "consignments_in_review"],
    charts: ["registrations", "consignmentsFunnel"],
  },
  fulfilment: {
    kpis: ["to_dispatch", "days_to_dispatch", "dispatched", "waiting_over_7_days"],
    charts: ["dispatch", "waitingByAge"],
  },
  compliance: {
    kpis: ["open_cases", "days_to_clear", "cases_opened", "cases_closed"],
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
    for (const id of set.kpis) {
      let def = homeKpiDefinition(id);
      if (def.unit === "pence" && !money) {
        if (!def.countFallback) continue;
        def = homeKpiDefinition(def.countFallback);
      }
      if (!can(def.requires)) continue;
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

// ---------------------------------------------------------------------------------------------
// Response
// ---------------------------------------------------------------------------------------------

const int = z.number().int();
const nullableInt = int.nullable();
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoInstant = z.string().datetime({ offset: true });

export const homeMetricsSaleRefSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** The department slug, or null for a sale outside the fourteen. */
  department: z.string().nullable(),
  endedAt: isoInstant,
});
export type HomeMetricsSaleRef = z.infer<typeof homeMetricsSaleRefSchema>;

export const HOME_SERIES_GRAINS = ["hour", "day", "week", "sale"] as const;
export type HomeSeriesGrain = (typeof HOME_SERIES_GRAINS)[number];

export const homeSeriesPointSchema = z.object({
  /** The bucket: a London day ("2026-12-03"), the day a week starts, a London hour, or a sale's end. */
  at: z.string(),
  value: nullableInt,
  /** Present on a By sale point. */
  saleId: z.string().optional(),
});

export const homeSeriesSchema = z.object({
  grain: z.enum(HOME_SERIES_GRAINS),
  /** True when each point is the running total so far (flows that add up); false for the value in that bucket. */
  cumulative: z.boolean(),
  points: z.array(homeSeriesPointSchema),
});
export type HomeSeries = z.infer<typeof homeSeriesSchema>;

export const HOME_COMPARISON_BASES = [
  "previous_period",
  "previous_day",
  "previous_sale",
  "balance_30_days_ago",
] as const;
export type HomeComparisonBasis = (typeof HOME_COMPARISON_BASES)[number];

export const homeKpiSchema = z.object({
  id: z.string(),
  kind: z.enum(HOME_KPI_KINDS),
  unit: z.enum(HOME_KPI_UNITS),
  riseIsGood: z.boolean(),
  /** What the figure covers: the chosen period, "tonight", "now", or the last 30 days (a flow that is not about one sale under By sale). */
  window: z.enum(["period", "tonight", "now", "last_30_days", "sale"]),
  value: nullableInt,
  comparison: z.object({
    basis: z.enum(HOME_COMPARISON_BASES),
    value: nullableInt,
    /** By sale: the sale the figure is for and the one it is compared with. */
    sale: homeMetricsSaleRefSchema.optional(),
    previousSale: homeMetricsSaleRefSchema.optional(),
  }),
  series: homeSeriesSchema,
});
export type HomeKpiDto = z.infer<typeof homeKpiSchema>;

const deptSlug = z.string();

const runningPoint = z.object({ at: z.string(), runningPence: int });

export const homeSalesPerformanceSchema = z.object({
  grain: z.enum(["day", "week"]),
  /** Hammer as a running total, one point per bucket up to today. */
  current: z.array(
    z.object({
      at: z.string(),
      dayNumber: int,
      hammerRunningPence: int,
      salesClosed: int,
    }),
  ),
  /** The period before, lined up by position: previous[i] is the bucket that current[i] is compared with. */
  previous: z.array(
    z.object({
      at: z.string(),
      dayNumber: int,
      hammerRunningPence: int,
      salesClosed: int,
    }),
  ),
  totalPence: int,
  previousTotalPence: int,
});

export const homeSalesColumnsSchema = z.object({
  /** The last eight closed sales, oldest first. */
  sales: z.array(
    z.object({
      sale: homeMetricsSaleRefSchema,
      hammerPence: int,
      soldLots: int,
      closedLots: int,
    }),
  ),
});

export const homeSellThroughByDepartmentSchema = z.object({
  /** Every department from the registry, in its order. */
  rows: z.array(
    z.object({
      department: deptSlug,
      closedLots: int,
      soldLots: int,
      /** Null when no lots closed ("No lots closed"). */
      sellThroughBps: nullableInt,
      previousSellThroughBps: nullableInt,
      /** Bids per closed lot in hundredths (2.5 bids a lot is 250); null when no lots closed. */
      bidsPerLotHundredths: nullableInt,
      /** By sale: the department's own last closed sale. */
      sale: homeMetricsSaleRefSchema.optional(),
    }),
  ),
  houseSellThroughBps: nullableInt,
  houseBidsPerLotHundredths: nullableInt,
});

export const homeMoneyPipelineSchema = z.object({
  /** Always the last 30 days, also under By sale. */
  windowDays: z.literal(30),
  fromBuyers: z.object({ invoicedPence: int, paidPence: int, unpaidPence: int }),
  toSellers: z.object({
    owedPence: int,
    paidOutPence: int,
    duePence: int,
    /** The part of what is due that sits in failed payouts. */
    failedPence: int,
  }),
});

export const homeCashInOutSchema = z.object({
  grain: z.enum(["day", "week"]),
  cashIn: z.array(runningPoint),
  cashOut: z.array(runningPoint),
});

const ageBucketIds = ["d0_7", "d8_14", "d15_30", "d31_60", "d61_plus"] as const;
export const HOME_AGE_BUCKETS = ageBucketIds;
const waitingBucketIds = ["d0_1", "d2_3", "d4_7", "d8_14", "d15_plus"] as const;
export const HOME_WAITING_BUCKETS = waitingBucketIds;

export const homeUnpaidInvoicesByAgeSchema = z.object({
  buckets: z.array(z.object({ id: z.enum(ageBucketIds), count: int, pence: int })),
});

export const homeSellThroughBySaleSchema = z.object({
  /** The last eight closed sales of the department, oldest first. */
  sales: z.array(
    z.object({
      sale: homeMetricsSaleRefSchema,
      closedLots: int,
      soldLots: int,
      sellThroughBps: nullableInt,
    }),
  ),
});

export const HOME_FUNNEL_STAGES = ["received", "reviewed", "accepted", "converted"] as const;
export const homeConsignmentsFunnelSchema = z.object({
  stages: z.array(z.object({ id: z.enum(HOME_FUNNEL_STAGES), count: int })),
});

export const homeTonightBiddingSchema = z.object({
  /** Bids so far on the lots closing in each 15 minutes tonight. */
  slots: z.array(z.object({ startsAt: isoInstant, lots: int, bids: int })),
});

export const homeRegistrationsSchema = z.object({
  grain: z.enum(["hour", "day", "week"]),
  /** Running total of registrations requested. */
  points: z.array(z.object({ at: z.string(), runningCount: int })),
});

export const homeDispatchSchema = z.object({
  grain: z.enum(["day", "week"]),
  points: z.array(z.object({ at: z.string(), dispatched: int, booked: int })),
  /** Collections booked for the next seven London days. */
  bookedAhead: z.array(z.object({ at: dayKey, count: int })),
});

export const homeWaitingByAgeSchema = z.object({
  buckets: z.array(z.object({ id: z.enum(waitingBucketIds), count: int })),
});

export const homeCaseFlowSchema = z.object({
  grain: z.enum(["day", "week"]),
  points: z.array(z.object({ at: z.string(), opened: int, closed: int })),
});

export const homeOpenCasesByAgeSchema = z.object({
  buckets: z.array(z.object({ id: z.enum(ageBucketIds), count: int })),
});

export const homeMetricsChartsSchema = z.object({
  salesPerformance: homeSalesPerformanceSchema.optional(),
  salesColumns: homeSalesColumnsSchema.optional(),
  sellThroughByDepartment: homeSellThroughByDepartmentSchema.optional(),
  moneyPipeline: homeMoneyPipelineSchema.optional(),
  cashInOut: homeCashInOutSchema.optional(),
  unpaidInvoicesByAge: homeUnpaidInvoicesByAgeSchema.optional(),
  sellThroughBySale: homeSellThroughBySaleSchema.optional(),
  consignmentsFunnel: homeConsignmentsFunnelSchema.optional(),
  tonightBidding: homeTonightBiddingSchema.optional(),
  registrations: homeRegistrationsSchema.optional(),
  dispatch: homeDispatchSchema.optional(),
  waitingByAge: homeWaitingByAgeSchema.optional(),
  caseFlow: homeCaseFlowSchema.optional(),
  openCasesByAge: homeOpenCasesByAgeSchema.optional(),
});
export type HomeMetricsCharts = z.infer<typeof homeMetricsChartsSchema>;

export const homeMetricsSchema = z.object({
  period: z.enum(HOME_METRICS_PERIODS),
  department: homeMetricsDepartmentSchema,
  timeZone: z.literal(HOME_METRICS_TIME_ZONE),
  generatedAt: isoInstant,
  /** The London days the period covers, both ends included (null under By sale). */
  window: z.object({ from: dayKey, to: dayKey }).nullable(),
  /** By sale: the last closed sale and the one before it in its department (any department under All). */
  sales: z
    .object({
      latest: homeMetricsSaleRefSchema.nullable(),
      previous: homeMetricsSaleRefSchema.nullable(),
    })
    .optional(),
  roles: z.array(
    z.object({
      role: z.string(),
      kpiIds: z.array(z.string()),
    }),
  ),
  kpis: z.array(homeKpiSchema),
  charts: homeMetricsChartsSchema,
});
export type HomeMetricsDto = z.infer<typeof homeMetricsSchema>;
