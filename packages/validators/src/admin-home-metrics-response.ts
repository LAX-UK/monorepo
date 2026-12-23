import { z } from "zod";
import {
  HOME_KPI_KINDS,
  HOME_KPI_UNITS,
  HOME_METRICS_PERIODS,
  HOME_METRICS_TIME_ZONE,
  homeMetricsDepartmentSchema,
} from "./admin-home-metrics.js";

/**
 * What `GET /admin/home/metrics` answers. Kept apart from the request and registry half of the
 * file so that the browser, which only reads the registry (chart and KPI ids), does not ship
 * these schemas: only the API and the server loader parse a response.
 */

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
  /** Where the sale ran. `atg` sales are read from ATG's results; absent means LAX. */
  platform: z.enum(["lax", "atg"]).optional(),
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
  /** True when nothing records this figure yet: `value` is null and the page draws "—", not 0. */
  notYetAvailable: z.boolean().optional(),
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
  /** True when the window closed ATG sales and no LAX sale: ATG is invoiced outside LAX, so there is nothing to show. */
  atgOnly: z.boolean().optional(),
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
  /** True when the sales figures include results of sales run on ATG (not a LAX sale or invoice). */
  includesAtg: z.boolean().optional(),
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
