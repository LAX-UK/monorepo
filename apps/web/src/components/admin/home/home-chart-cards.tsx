import { HOME_CHART_LABELS } from "@/lib/admin/home/home-registry";
import { DEPARTMENTS } from "@auction/domain";
import type { ChartCardProps } from "@auction/staff-ui/charts";
import type { HomeChartId, HomeMetricsDto } from "@auction/validators";
import { type BuiltChart, type ChartBuildContext, departmentFilters } from "./home-chart-shared";
import {
  caseFlow,
  cashInOut,
  consignmentsFunnel,
  dispatch,
  openCasesByAge,
  registrations,
  tonightBidding,
  unpaidInvoicesByAge,
  waitingByAge,
} from "./home-role-charts";
import {
  moneyPipeline,
  salesColumns,
  salesPerformance,
  sellThroughByDepartment,
  sellThroughBySale,
} from "./home-sales-charts";

/**
 * What each Home chart draws from the series API: its title, caption, legend, the kit chart and
 * the words for its summary. A chart whose data is empty says so through the card's empty state;
 * a chart the response did not carry (though the person may see it) is an error for that card
 * alone. Money appears only in the money charts, which the model leaves out without finance.
 */

type ChartFrame = Pick<
  ChartCardProps,
  "tableToggle" | "skeleton" | "skeletonRows" | "bodyHeight" | "filters" | "filterLabel"
>;

type FrameShape = Pick<
  ChartCardProps,
  "skeleton" | "tableToggle" | "skeletonRows" | "bodyHeight"
> & {
  /** Carries the department filter when it is the page's one filterable chart. */
  filterable?: true;
};

const PLOT: FrameShape = { skeleton: "plot", tableToggle: true };
const FRAMES: Readonly<Record<HomeChartId, FrameShape>> = {
  salesPerformance: { ...PLOT, filterable: true },
  salesColumns: { ...PLOT, filterable: true },
  sellThroughBySale: { ...PLOT, filterable: true },
  sellThroughByDepartment: {
    skeleton: "bars",
    skeletonRows: DEPARTMENTS.length,
    bodyHeight: "bars",
    tableToggle: false,
  },
  moneyPipeline: { skeleton: "stages", tableToggle: false },
  cashInOut: PLOT,
  unpaidInvoicesByAge: PLOT,
  consignmentsFunnel: PLOT,
  tonightBidding: PLOT,
  registrations: PLOT,
  dispatch: PLOT,
  waitingByAge: PLOT,
  caseFlow: PLOT,
  openCasesByAge: PLOT,
};

/**
 * The frame a chart sits in, whatever state it is in: the same toggle, filters and skeleton shape
 * in loading, error and ready, so the card never changes height when its data arrives.
 */
export function homeChartFrame(id: HomeChartId, ctx: ChartBuildContext): ChartFrame {
  const { filterable, ...shape } = FRAMES[id];
  return {
    ...shape,
    ...(filterable && ctx.departmentFilter
      ? { filters: departmentFilters(ctx.state), filterLabel: "Department" }
      : {}),
  };
}

/** What the chart `id` draws from the response, or null when the response did not carry it. */
export function buildHomeChart(
  id: HomeChartId,
  metrics: Pick<HomeMetricsDto, "charts" | "window">,
  ctx: ChartBuildContext,
  now: Date,
): BuiltChart | null {
  const { charts } = metrics;
  switch (id) {
    case "salesPerformance":
      return charts.salesPerformance ? salesPerformance(charts.salesPerformance, ctx) : null;
    case "salesColumns":
      return charts.salesColumns ? salesColumns(charts.salesColumns) : null;
    case "sellThroughByDepartment":
      return charts.sellThroughByDepartment
        ? sellThroughByDepartment(charts.sellThroughByDepartment, ctx)
        : null;
    case "moneyPipeline":
      return charts.moneyPipeline ? moneyPipeline(charts.moneyPipeline, ctx) : null;
    case "cashInOut":
      return charts.cashInOut ? cashInOut(charts.cashInOut, ctx) : null;
    case "unpaidInvoicesByAge":
      return charts.unpaidInvoicesByAge ? unpaidInvoicesByAge(charts.unpaidInvoicesByAge) : null;
    case "sellThroughBySale":
      return charts.sellThroughBySale ? sellThroughBySale(charts.sellThroughBySale, ctx) : null;
    case "consignmentsFunnel":
      return charts.consignmentsFunnel ? consignmentsFunnel(charts.consignmentsFunnel) : null;
    case "tonightBidding":
      return charts.tonightBidding ? tonightBidding(charts.tonightBidding, now.getTime()) : null;
    case "registrations":
      return charts.registrations ? registrations(charts.registrations, ctx) : null;
    case "dispatch":
      return charts.dispatch ? dispatch(charts.dispatch, metrics.window) : null;
    case "waitingByAge":
      return charts.waitingByAge ? waitingByAge(charts.waitingByAge) : null;
    case "caseFlow":
      return charts.caseFlow ? caseFlow(charts.caseFlow) : null;
    case "openCasesByAge":
      return charts.openCasesByAge ? openCasesByAge(charts.openCasesByAge) : null;
  }
}

const AGE_NONE = [] as const;

/** Every chart with nothing in it: what a card's header says before there is anything to draw. */
const NO_CHARTS: Pick<HomeMetricsDto, "charts" | "window"> = {
  window: null,
  charts: {
    salesPerformance: {
      grain: "day",
      current: [],
      previous: [],
      totalPence: 0,
      previousTotalPence: 0,
    },
    salesColumns: { sales: [] },
    sellThroughByDepartment: {
      rows: [],
      houseSellThroughBps: null,
      houseBidsPerLotHundredths: null,
    },
    moneyPipeline: {
      windowDays: 30,
      fromBuyers: { invoicedPence: 0, paidPence: 0, unpaidPence: 0 },
      toSellers: { owedPence: 0, paidOutPence: 0, duePence: 0, failedPence: 0 },
    },
    cashInOut: { grain: "day", cashIn: [], cashOut: [] },
    unpaidInvoicesByAge: { buckets: [...AGE_NONE] },
    sellThroughBySale: { sales: [] },
    consignmentsFunnel: { stages: [] },
    tonightBidding: { slots: [] },
    registrations: { grain: "day", points: [] },
    dispatch: { grain: "day", points: [], bookedAhead: [] },
    waitingByAge: { buckets: [...AGE_NONE] },
    caseFlow: { grain: "day", points: [] },
    openCasesByAge: { buckets: [...AGE_NONE] },
  },
};

/**
 * A chart's header before, or without, its data: title, caption and legend as the chart draws
 * them, so the loading skeleton and the failed card are as tall as the card they stand in for.
 */
export function homeChartHead(
  id: HomeChartId,
  ctx: ChartBuildContext,
): Pick<BuiltChart, "title" | "caption" | "legend"> {
  const built = buildHomeChart(id, NO_CHARTS, ctx, new Date(0));
  return {
    title: built?.title ?? homeChartTitle(id, ctx),
    ...(built?.caption ? { caption: built.caption } : {}),
    ...(built?.legend ? { legend: built.legend } : {}),
  };
}

/**
 * The empty and failed body of the two charts whose skeleton is taller than the card's default
 * (a row per department, two groups of rows), so a block that fails or turns out empty does not
 * shorten under the skeleton that stood in for it.
 */
const BODY_MIN: Partial<Record<HomeChartId, string>> = {
  sellThroughByDepartment:
    "[&>[role=alert]]:min-h-[584px]! [&>div.bg-staff-sunken]:min-h-[584px]! max-[640px]:[&>[role=alert]]:min-h-[952px]! max-[640px]:[&>div.bg-staff-sunken]:min-h-[952px]!",
  moneyPipeline: "[&>[role=alert]]:min-h-[360px]! [&>div.bg-staff-sunken]:min-h-[360px]!",
};

export function homeChartBodyClass(id: HomeChartId): string | undefined {
  return BODY_MIN[id];
}

/** The title a chart carries before its data arrives (the loading and error states). */
export function homeChartTitle(
  id: HomeChartId,
  ctx: Pick<ChartBuildContext, "tonightOnly">,
): string {
  if (id === "salesColumns") return "Sales performance";
  if (id === "registrations" && ctx.tonightOnly) return "Registrations for tonight";
  return HOME_CHART_LABELS[id];
}

export type { BuiltChart, ChartBuildContext } from "./home-chart-shared";
export { departmentFilters } from "./home-chart-shared";
