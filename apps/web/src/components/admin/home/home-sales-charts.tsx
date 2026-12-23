import {
  BarList,
  type BarListRow,
  type LegendEntry,
  MONEY_FORMAT,
  SaleColumns,
  StageBars,
  type StageGroup,
  TrendChart,
  type TrendPoint,
  formatCompactMoney,
  formatExactMoney,
  formatMetricValue,
  metricChange,
} from "@auction/staff-ui/charts";
import type { HomeMetricsDto } from "@auction/validators";
import {
  type BuiltChart,
  type ChartBuildContext,
  RATE_FORMAT,
  SELL_THROUGH_METRIC,
  against,
  percent,
  plural,
  saleHeading,
  withAtgNote,
} from "./home-chart-shared";
import { dayLabel, departmentLabel, periodDays, tickLabel } from "./home-format";
import { HOME_CHART_LISTS, HOME_LOTS_LIST } from "./home-links";

/** Money is LAX invoices only, so a window of only ATG sales says where those are invoiced. */
export const ATG_PIPELINE_NOTE =
  "ATG sales are invoiced outside LAX, so they are not in the pipeline.";

export function salesPerformance(
  data: NonNullable<HomeMetricsDto["charts"]["salesPerformance"]>,
  ctx: ChartBuildContext,
  includesAtg?: boolean,
): BuiltChart {
  const weekly = data.grain === "week";
  const days = periodDays(ctx.state.period);
  const current = `Last ${days} days`;
  const before = `Previous ${days} days`;
  const points: TrendPoint[] = data.current.map((point, index) => {
    const ghost = data.previous[index];
    return {
      heading: weekly
        ? `Week ${index + 1} · from ${dayLabel(point.at)}`
        : `Day ${point.dayNumber} · ${dayLabel(point.at)}`,
      tick: tickLabel(point.at),
      value: point.hammerRunningPence,
      ghostValue: ghost ? ghost.hammerRunningPence : null,
      ...(ghost ? { ghostLabel: dayLabel(ghost.at) } : {}),
      ...(point.salesClosed > 0 ? { note: `Sales closed ${point.salesClosed}` } : {}),
    };
  });
  const last = points[points.length - 1];
  const unit = weekly ? "weeks" : "days";
  const summary = last
    ? `Hammer, running total: ${formatExactMoney(last.value)} after ${points.length} ${unit}${against(
        last.value,
        last.ghostValue,
        `the previous ${days} days`,
      )}.`
    : "Hammer, running total: no sales have closed yet.";
  return {
    title: "Sales performance",
    caption: withAtgNote("Hammer, running total", includesAtg),
    legend: [
      { label: current, mark: "line" },
      { label: before, mark: "ghost" },
    ],
    empty: points.length === 0,
    body: (
      <TrendChart
        points={points}
        slots={Math.max(points.length, data.previous.length)}
        ghost={data.previous.map((point) => ({ value: point.hammerRunningPence }))}
        name="Hammer, running total"
        tableTitle="Sales performance"
        ghostName={before}
        format={MONEY_FORMAT}
        summary={summary}
      />
    ),
  };
}

export function salesColumns(
  data: NonNullable<HomeMetricsDto["charts"]["salesColumns"]>,
): BuiltChart {
  const sales = data.sales.slice(-8);
  const latest = sales[sales.length - 1];
  return {
    title: "Sales performance",
    caption: withAtgNote(
      "Hammer per sale, last 8 closed",
      sales.some((entry) => entry.sale.platform === "atg"),
    ),
    legend: [
      { label: "Latest sale", mark: "ink" },
      { label: "Earlier sales", mark: "subtle" },
    ],
    empty: sales.length === 0,
    body: (
      <SaleColumns
        sales={sales.map((entry) => ({
          tick: tickLabel(entry.sale.endedAt),
          heading: saleHeading(entry.sale),
          value: entry.hammerPence,
          note: `${entry.soldLots} of ${plural(entry.closedLots, "lot", "lots")} sold`,
        }))}
        name="Hammer"
        tableTitle="Sales performance"
        format={MONEY_FORMAT}
        summary={
          latest
            ? `Hammer for the last ${sales.length} closed sales. The latest, ${latest.sale.title}, made ${formatExactMoney(latest.hammerPence)}.`
            : "No sale has closed yet."
        }
      />
    ),
  };
}

// ---------------------------------------------------------------------------------------------
// Sell-through and bidding by department (H12)
// ---------------------------------------------------------------------------------------------

export function sellThroughByDepartment(
  data: NonNullable<HomeMetricsDto["charts"]["sellThroughByDepartment"]>,
  ctx: ChartBuildContext,
  includesAtg?: boolean,
): BuiltChart {
  const rows: BarListRow[] = data.rows.map((row) => ({
    id: row.department,
    name: departmentLabel(row.department),
    percent: percent(row.sellThroughBps),
    sold: row.soldLots,
    offered: row.closedLots,
    bidsPerLot: row.bidsPerLotHundredths === null ? null : row.bidsPerLotHundredths / 100,
    change: metricChange(SELL_THROUGH_METRIC, row.sellThroughBps, row.previousSellThroughBps),
    href: HOME_LOTS_LIST,
  }));
  const house = percent(data.houseSellThroughBps);
  const legend: LegendEntry[] = [];
  if (house !== null) {
    legend.push({
      label: `House average ${formatMetricValue({ unit: "rate" }, data.houseSellThroughBps).text}`,
      mark: "tick",
    });
  }
  return {
    title: "Sell-through and bidding by department",
    caption: withAtgNote(
      ctx.state.period === "sale"
        ? "Last closed sale in each department"
        : "Closed lots in the period",
      includesAtg,
    ),
    legend,
    empty: data.rows.every((row) => row.closedLots === 0),
    body: (
      <BarList
        rows={rows}
        houseAverage={house}
        label="Sell-through and bidding by department"
        Link={ctx.Link}
      />
    ),
  };
}

// ---------------------------------------------------------------------------------------------
// Money pipeline (H13)
// ---------------------------------------------------------------------------------------------

export function moneyPipeline(
  data: NonNullable<HomeMetricsDto["charts"]["moneyPipeline"]>,
  ctx: ChartBuildContext,
): BuiltChart {
  const { fromBuyers, toSellers } = data;
  const groups: StageGroup[] = [
    {
      id: "buyers",
      title: "From buyers",
      rows: [
        {
          id: "invoiced",
          label: "Invoiced",
          value: fromBuyers.invoicedPence,
          segment: false,
          href: HOME_CHART_LISTS.invoiced,
        },
        { id: "paid", label: "Paid", value: fromBuyers.paidPence, href: HOME_CHART_LISTS.paid },
        {
          id: "unpaid",
          label: "Unpaid",
          value: fromBuyers.unpaidPence,
          href: HOME_CHART_LISTS.unpaid,
        },
      ],
    },
    {
      id: "sellers",
      title: "To sellers",
      rows: [
        {
          id: "owed",
          label: "Owed",
          value: toSellers.owedPence,
          segment: false,
          href: HOME_CHART_LISTS.owed,
        },
        {
          id: "paid-out",
          label: "Paid out",
          value: toSellers.paidOutPence,
          href: HOME_CHART_LISTS.paidOut,
        },
        {
          id: "due",
          label: "Due",
          value: toSellers.duePence,
          href: HOME_CHART_LISTS.due,
          ...(toSellers.failedPence > 0
            ? {
                tone: "warning" as const,
                warning: `${formatCompactMoney(toSellers.failedPence)} in failed payouts`,
                warningExact: `${formatExactMoney(toSellers.failedPence)} in failed payouts`,
              }
            : {}),
        },
      ],
    },
  ];
  return {
    title: "Money pipeline",
    caption:
      ctx.state.period === "sale"
        ? "Sales closed in the last 30 days"
        : "Sales closed in the period",
    empty: fromBuyers.invoicedPence === 0 && toSellers.owedPence === 0,
    ...(data.atgOnly
      ? { emptyText: "No LAX invoices in this period", emptyDetail: ATG_PIPELINE_NOTE }
      : {}),
    body: <StageBars groups={groups} Link={ctx.Link} />,
  };
}

export function sellThroughBySale(
  data: NonNullable<HomeMetricsDto["charts"]["sellThroughBySale"]>,
  ctx: ChartBuildContext,
): BuiltChart {
  const sales = data.sales.slice(-8);
  const latest = sales[sales.length - 1];
  return {
    title: "Sell-through by sale",
    caption: withAtgNote(
      ctx.state.dept === "all"
        ? "Last 8 closed sales"
        : `Last 8 closed ${departmentLabel(ctx.state.dept)} sales`,
      sales.some((entry) => entry.sale.platform === "atg"),
    ),
    legend: [
      { label: "Latest sale", mark: "ink" },
      { label: "Earlier sales", mark: "subtle" },
    ],
    empty: sales.length === 0,
    body: (
      <SaleColumns
        sales={sales.map((entry) => ({
          tick: tickLabel(entry.sale.endedAt),
          heading: saleHeading(entry.sale),
          value: entry.sellThroughBps ?? 0,
          note:
            entry.sellThroughBps === null
              ? "No lots closed"
              : `${entry.soldLots} of ${plural(entry.closedLots, "lot", "lots")} sold`,
        }))}
        name="Sell-through"
        tableTitle="Sell-through by sale"
        format={RATE_FORMAT}
        summary={
          latest
            ? `Sell-through for the last ${sales.length} closed sales. The latest, ${latest.sale.title}, sold ${formatMetricValue({ unit: "rate" }, latest.sellThroughBps).text}.`
            : "No sale has closed yet."
        }
      />
    ),
  };
}
