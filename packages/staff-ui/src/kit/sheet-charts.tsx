"use client";

import { ArrowRight } from "lucide-react";
import {
  BarList,
  type BarListRow,
  COUNT_FORMAT,
  ChartCard,
  ColumnChart,
  type ColumnDatum,
  type ColumnTone,
  MONEY_FORMAT,
  SaleColumns,
  StaffChartIsland,
  StaffKpiTile,
  StageBars,
  TrendChart,
  type TrendPoint,
  defineMetrics,
  metricChange,
} from "../charts/index.js";
import { staffShortDateFormat } from "../lib/format.js";
import { Link } from "./kit-data.js";
import { KitSection, KitState } from "./kit-frame.js";

const METRICS = defineMetrics({
  hammer_total: {
    id: "hammer_total",
    label: "Hammer total",
    kind: "flow",
    unit: "pence",
    changeUnit: "percent",
    riseIsGood: true,
    capability: "finance.read",
  },
  sell_through: {
    id: "sell_through",
    label: "Sell-through",
    kind: "flow",
    unit: "rate",
    changeUnit: "points",
    riseIsGood: true,
    capability: "admin.read",
  },
  unpaid_over_7_days: {
    id: "unpaid_over_7_days",
    label: "Unpaid over 7 days",
    kind: "balance",
    unit: "pence",
    changeUnit: "pence",
    riseIsGood: false,
    capability: "finance.read",
  },
  to_dispatch: {
    id: "to_dispatch",
    label: "To dispatch",
    kind: "balance",
    unit: "count",
    changeUnit: "count",
    riseIsGood: false,
    capability: "fulfilment.read",
  },
  bids_per_lot: {
    id: "bids_per_lot",
    label: "Bids per lot",
    kind: "flow",
    unit: "ratio",
    changeUnit: "ratio",
    riseIsGood: true,
    capability: "admin.read",
  },
  days_to_clear: {
    id: "days_to_clear",
    label: "Days to clear",
    kind: "balance",
    unit: "days",
    changeUnit: "days",
    riseIsGood: false,
    capability: "compliance.read",
  },
});

const pounds = (value: number) => value * 100;

const dayFormat = staffShortDateFormat({ weekday: "short", day: "numeric", month: "short" });
const tickFormat = staffShortDateFormat({ day: "numeric", month: "short" });
const at = (month: number, day: number) => new Date(Date.UTC(2026, month, day, 12));

/** 21 days of a 30-day period so far, as a running total, with the period before as the ghost. */
const DAILY = [
  38, 41, 22, 0, 67, 93, 58, 31, 74, 120, 88, 64, 52, 0, 143, 176, 95, 112, 87, 135, 150,
];
const BEFORE = [
  30, 28, 40, 12, 51, 70, 49, 26, 61, 80, 66, 52, 48, 10, 97, 120, 72, 90, 70, 101, 99, 84, 77, 60,
  45, 91, 66, 58, 40, 62,
];

function running(values: readonly number[]): number[] {
  let total = 0;
  return values.map((value) => {
    total += value;
    return pounds(Math.round(total * 1100));
  });
}

const CURRENT = running(DAILY);
const PREVIOUS = running(BEFORE);

const POINTS: TrendPoint[] = CURRENT.map((value, index) => ({
  heading: `Day ${index + 1} · ${dayFormat.format(at(11, index + 1))}`,
  tick: tickFormat.format(at(11, index + 1)),
  value,
  ghostValue: PREVIOUS[index] ?? null,
  ghostLabel: dayFormat.format(at(10, index + 1)),
  ...((DAILY[index] ?? 0) > 0
    ? { note: `Sales closed ${Math.max(1, Math.round((DAILY[index] ?? 0) / 40))}` }
    : {}),
}));

const GHOST = PREVIOUS.map((value) => ({ value }));

const LAST = POINTS[POINTS.length - 1] as TrendPoint;

const TREND_SUMMARY = `Hammer, running total: ${MONEY_FORMAT.exact(LAST.value)} after 21 days, up ${
  metricChange(METRICS.hammer_total, LAST.value, LAST.ghostValue ?? null)?.text ?? "0%"
} on the previous 30 days.`;

function Trend({ compact = false }: { compact?: boolean }) {
  return (
    <TrendChart
      points={POINTS}
      slots={30}
      ghost={GHOST}
      name="Hammer, running total"
      ghostName="Previous 30 days"
      format={MONEY_FORMAT}
      summary={TREND_SUMMARY}
      compact={compact}
    />
  );
}

const TREND_LEGEND = [
  { label: "Hammer, running total", mark: "line" },
  { label: "Previous 30 days", mark: "ghost" },
] as const;

const DEPARTMENTS = [
  { label: "All", href: "#all", current: true },
  { label: "Watches", href: "#watches" },
  { label: "Jewellery", href: "#jewellery" },
  { label: "Wine", href: "#wine" },
  { label: "Art", href: "#art" },
];

const DEPT_LEGEND = [
  { label: "Sell-through", mark: "ink" },
  { label: "House average 71%", mark: "tick" },
] as const;

const SALES: Array<Omit<ColumnDatum, "tone">> = [
  [412_000, "Watches", "28 Sep"],
  [286_000, "Jewellery", "05 Oct"],
  [538_000, "Art", "12 Oct"],
  [194_000, "Wine", "19 Oct"],
  [655_000, "Watches", "26 Oct"],
  [472_000, "Jewellery", "02 Nov"],
  [731_000, "Art", "09 Nov"],
  [4_860_000, "Watches", "16 Nov"],
].map(([value, department, date]) => ({
  tick: String(date),
  heading: `${date} · ${department}`,
  value: pounds(Number(value) / 10),
  note: `${department} sale`,
}));

const STAGES: ColumnDatum[] = [
  ["Mon 14", 7, "past"],
  ["Tue 15", 11, "past"],
  ["Wed 16", 4, "past"],
  ["Thu 17", 15, "past"],
  ["Fri 18", 9, "past"],
  ["Sat 19", 3, "past"],
  ["Sun 20", 0, "past"],
  ["Mon 21", 6, "current"],
  ["Tue 22", 8, "booked"],
  ["Wed 23", 12, "booked"],
  ["Thu 24", 5, "booked"],
].map(([tick, value, tone]) => ({
  tick: String(tick).replace(/^\w+ /, ""),
  heading: String(tick),
  value: Number(value),
  tone: tone as ColumnTone,
  note: tone === "booked" ? "Booked" : tone === "current" ? "Today" : "Dispatched",
}));

const DEPARTMENT_ROWS: BarListRow[] = [
  {
    id: "watches",
    name: "Watches",
    percent: 84,
    sold: 126,
    offered: 150,
    bidsPerLot: 6.4,
    change: metricChange(METRICS.sell_through, 8400, 7980),
    href: "#watches",
  },
  {
    id: "jewellery",
    name: "Jewellery",
    percent: 68,
    sold: 204,
    offered: 300,
    bidsPerLot: 4.1,
    change: metricChange(METRICS.sell_through, 6800, 7120),
    href: "#jewellery",
  },
  {
    id: "art",
    name: "Modern & contemporary art",
    percent: 52,
    sold: 78,
    offered: 150,
    bidsPerLot: 3.2,
    change: metricChange(METRICS.sell_through, 5200, 5200),
    href: "#art",
  },
  {
    id: "wine",
    name: "Wine & spirits",
    percent: 100,
    sold: 90,
    offered: 90,
    bidsPerLot: 9.8,
    change: metricChange(METRICS.sell_through, 10000, 9300),
    href: "#wine",
  },
  {
    id: "books",
    name: "Books",
    percent: null,
    sold: 0,
    offered: 0,
    bidsPerLot: null,
    change: null,
    href: "#books",
  },
];

const PIPELINE = [
  {
    id: "buyers",
    title: "From buyers",
    rows: [
      {
        id: "invoiced",
        label: "Invoiced",
        value: pounds(2_410_000),
        segment: false,
        href: "#invoiced",
      },
      { id: "paid", label: "Paid", value: pounds(2_196_000), href: "#paid" },
      { id: "unpaid", label: "Unpaid", value: pounds(214_000), href: "#unpaid" },
    ],
  },
  {
    id: "sellers",
    title: "To sellers",
    rows: [
      { id: "owed", label: "Owed", value: pounds(1_902_000), segment: false, href: "#owed" },
      { id: "paid-out", label: "Paid out", value: pounds(1_880_000), href: "#paid-out" },
      {
        id: "due",
        label: "Due",
        value: pounds(22_000),
        href: "#due",
        tone: "warning",
        warning: "2 payouts failed",
      },
    ],
  },
] as const;

const Retry = () => (
  <Link
    href="#retry"
    className="text-staff-xs font-medium text-staff-fg underline underline-offset-2"
  >
    Try again
  </Link>
);

function Tiles({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-4 max-sm:-mx-4 lg:grid-cols-4">{children}</div>;
}

const RUN_HAMMER = CURRENT.map((value) => value);

export function SheetCharts() {
  return (
    <>
      <StaffChartIsland />
      <KitSection
        id="kit-kpi-tile"
        title="StaffKpiTile"
        description="One KPI in four fixed rows: label, value with sparkline, change, context. 112px tall (104 on a phone) in every state. The change is arrow and words in its own unit; green when the move is good news and red when bad, whichever way it points."
      >
        <KitState label="Flow, money (running total, soft fill)">
          <Tiles>
            <StaffKpiTile
              metric={METRICS.hammer_total}
              value={LAST.value}
              change={metricChange(METRICS.hammer_total, LAST.value, LAST.ghostValue ?? null)}
              basis="vs previous 30 days"
              series={RUN_HAMMER}
              context="Finance acts on this"
              href="#hammer"
              Link={Link}
            />
            <StaffKpiTile
              metric={METRICS.hammer_total}
              value={pounds(86_432)}
              change={metricChange(METRICS.hammer_total, pounds(86_432), pounds(112_000))}
              basis="vs previous 7 days"
              series={[2, 5, 9, 14, 20, 31, 86].map((v) => pounds(v * 1000))}
              context="Under £10k shows in full"
              href="#hammer-small"
              Link={Link}
            />
            <StaffKpiTile
              metric={METRICS.hammer_total}
              value={pounds(4_864_000)}
              change={metricChange(METRICS.hammer_total, pounds(4_864_000), pounds(4_864_000))}
              basis="vs last sale"
              series={[1, 2, 3, 4, 4.5, 4.864].map((v) => pounds(v * 1_000_000))}
              context="Flat, so neutral"
            />
            <StaffKpiTile
              metric={METRICS.hammer_total}
              value={pounds(412_380)}
              change={null}
              series={[]}
              context="No earlier period to compare"
            />
          </Tiles>
        </KitState>
        <KitState label="Rates and balances (fitted, no fill, “now”)">
          <Tiles>
            <StaffKpiTile
              metric={METRICS.sell_through}
              value={6240}
              change={metricChange(METRICS.sell_through, 6240, 5810)}
              basis="vs previous 30 days"
              series={[5800, 5900, 5700, 6000, 6100, 6000, 6200, 6240]}
              context="Specialists chase the low rows"
              href="#sell-through"
              Link={Link}
            />
            <StaffKpiTile
              metric={METRICS.unpaid_over_7_days}
              value={pounds(86_400)}
              change={metricChange(METRICS.unpaid_over_7_days, pounds(86_400), pounds(61_000))}
              basis="vs 30 days ago"
              series={[40, 44, 52, 51, 60, 61, 75, 86].map((v) => pounds(v * 1000))}
              context="Finance chases 14 buyers"
              href="#unpaid"
              Link={Link}
            />
            <StaffKpiTile
              metric={METRICS.to_dispatch}
              value={42}
              change={metricChange(METRICS.to_dispatch, 42, 51)}
              basis="vs 30 days ago"
              series={[50, 55, 51, 49, 47, 44, 43, 42]}
              context="Down is better"
            />
            <StaffKpiTile
              metric={METRICS.days_to_clear}
              value={35}
              change={metricChange(METRICS.days_to_clear, 35, 20)}
              basis="vs 30 days ago"
              series={[20, 20, 24, 30, 32, 31, 34, 35]}
              context="Up is worse"
            />
          </Tiles>
        </KitState>
        <KitState label="Long values (value first, sparkline wraps out of sight)">
          <Tiles>
            <StaffKpiTile
              metric={METRICS.days_to_clear}
              value={1284}
              change={metricChange(METRICS.days_to_clear, 1284, 1100)}
              basis="vs 30 days ago"
              series={[1100, 1120, 1180, 1210, 1240, 1260, 1280, 1284]}
              context="128.4 days, sparkline hidden"
            />
            <StaffKpiTile
              metric={METRICS.hammer_total}
              value={pounds(128_456_789)}
              change={metricChange(METRICS.hammer_total, pounds(128_456_789), pounds(98_000_000))}
              basis="vs previous 30 days"
              series={[1, 2, 3, 4, 4.5, 4.864].map((v) => pounds(v * 1_000_000))}
              context="Long money, sparkline hidden"
            />
            <StaffKpiTile
              metric={METRICS.to_dispatch}
              value={64}
              change={metricChange(METRICS.to_dispatch, 64, 51)}
              basis="vs 30 days ago"
              series={[50, 55, 51, 49, 47, 44, 43, 64]}
              context="Short value keeps its sparkline"
            />
          </Tiles>
        </KitState>
        <KitState label="A ratio, in hundredths (312 reads 3.12)">
          <Tiles>
            <StaffKpiTile
              metric={METRICS.bids_per_lot}
              value={312}
              change={metricChange(METRICS.bids_per_lot, 312, 287)}
              basis="vs previous 30 days"
              context="Bids across lots sold"
            />
          </Tiles>
        </KitState>
        <KitState label="Loading, failed">
          <Tiles>
            <StaffKpiTile metric={METRICS.hammer_total} value={null} state="loading" />
            <StaffKpiTile
              metric={METRICS.sell_through}
              value={null}
              state="error"
              errorAction={<Retry />}
            />
            <StaffKpiTile metric={METRICS.to_dispatch} value={null} context="Nothing to show yet" />
            <StaffKpiTile
              metric={METRICS.unpaid_over_7_days}
              value={pounds(1_234_567)}
              change={metricChange(
                METRICS.unpaid_over_7_days,
                pounds(1_234_567),
                pounds(1_034_567),
              )}
              basis="vs 30 days ago"
              series={[1, 1.1, 1.05, 1.2, 1.234].map((v) => pounds(v * 1_000_000))}
              context="Long figure, never cut off"
            />
          </Tiles>
        </KitState>
      </KitSection>

      <KitSection
        id="kit-chart-card"
        title="ChartCard and TrendChart"
        description="The frame for every chart: title and legend in the header, filters as links, a table toggle. Hover or focus the plot for the crosshair and tooltip; arrow keys move it, Home and End jump, Esc closes. The same card in every state, each at the chart's own height."
      >
        <KitState label="Ready, with ghost, filters and legend">
          <ChartCard
            title="Sales performance"
            caption="Last 30 days, by day"
            legend={TREND_LEGEND}
            filters={DEPARTMENTS}
            filterLabel="Department"
            Link={Link}
          >
            <Trend />
          </ChartCard>
        </KitState>
        <KitState label="Tooltip open (hovered or focused)">
          <ChartCard
            title="Sales performance"
            caption="Last 30 days, by day"
            legend={TREND_LEGEND}
            Link={Link}
          >
            <div data-kit-open-tooltip="">
              <Trend />
            </div>
          </ChartCard>
        </KitState>
        <KitState label="Table view (the toggle pressed)">
          <ChartCard
            title="Sales performance"
            caption="Last 30 days, by day"
            legend={TREND_LEGEND}
            Link={Link}
          >
            <div data-kit-table-view="">
              <Trend />
            </div>
          </ChartCard>
        </KitState>
        <KitState label="Stale: updated 14:30">
          <ChartCard
            title="Sales performance"
            caption="Last 30 days, by day"
            updated="14:30"
            Link={Link}
          >
            <Trend />
          </ChartCard>
        </KitState>
        <KitState label="Refresh failed: figures kept">
          <ChartCard
            title="Sales performance"
            caption="Last 30 days, by day"
            refreshFailed={{ shown: "14:25" }}
            retry={<Retry />}
            Link={Link}
          >
            <Trend />
          </ChartCard>
        </KitState>
        <KitState label="New period loading: old figures at 60%, busy">
          <ChartCard title="Sales performance" caption="Last 7 days, by day" busy Link={Link}>
            <Trend />
          </ChartCard>
        </KitState>
        <KitState label="Loading: skeleton of the final plot">
          <ChartCard
            title="Sales performance"
            caption="Last 30 days, by day"
            legend={TREND_LEGEND}
            filters={DEPARTMENTS}
            filterLabel="Department"
            state="loading"
            Link={Link}
          />
        </KitState>
        <KitState label="Empty">
          <ChartCard
            title="Sales performance"
            caption="Last 30 days, by day"
            legend={TREND_LEGEND}
            filters={DEPARTMENTS}
            filterLabel="Department"
            state="empty"
            Link={Link}
          />
        </KitState>
        <KitState label="Error: first load failed, height kept">
          <ChartCard
            title="Sales performance"
            caption="Last 30 days, by day"
            legend={TREND_LEGEND}
            filters={DEPARTMENTS}
            filterLabel="Department"
            state="error"
            retry={<Retry />}
            Link={Link}
          />
        </KitState>
        <KitState label="No permission">
          <p className="m-0 text-staff-sm text-staff-muted">
            The card is not rendered: no placeholder, no blur. A chart of money is absent for a role
            without finance access.
          </p>
        </KitState>
        <KitState label="Counts (whole-number scale)">
          <ChartCard title="Registrations" caption="Last 30 days, by day" Link={Link}>
            <TrendChart
              points={[1, 2, 4, 5, 9, 12, 14].map((value, index) => ({
                heading: `Day ${index + 1}`,
                tick: `${index + 1}`,
                value,
              }))}
              slots={7}
              name="Registrations, running total"
              format={COUNT_FORMAT}
              summary="Registrations, running total: 14 after 7 days."
            />
          </ChartCard>
        </KitState>
      </KitSection>

      <KitSection
        id="kit-column-charts"
        title="SaleColumns and ColumnChart"
        description="Columns at most 24px wide with a 4px top radius. Sales: the last eight closed, the latest in ink with its value. Role charts: past quiet, today ink, booked as an outline, only the busiest labelled."
      >
        <KitState label="SaleColumns">
          <ChartCard title="Hammer by sale" caption="Last eight closed sales" Link={Link}>
            <SaleColumns
              sales={SALES}
              name="Hammer"
              format={MONEY_FORMAT}
              summary="Hammer for the last eight closed sales. The latest, Watches on 16 Nov, made £486,000."
            />
          </ChartCard>
        </KitState>
        <KitState label="ColumnChart: past, today, booked">
          <ChartCard
            title="Dispatch by day"
            caption="Parcels, this fortnight"
            legend={[
              { label: "Dispatched", mark: "subtle" },
              { label: "Today", mark: "ink" },
              { label: "Booked", mark: "outline" },
            ]}
            Link={Link}
          >
            <ColumnChart
              columns={STAGES}
              name="Parcels"
              format={COUNT_FORMAT}
              summary="Parcels dispatched by day: 6 today, 25 booked for the next three days."
            />
          </ChartCard>
        </KitState>
        <KitState label="Loading and empty at the same height">
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Hammer by sale" state="loading" Link={Link} />
            <ChartCard title="Hammer by sale" state="empty" Link={Link} />
          </div>
        </KitState>
      </KitSection>

      <KitSection
        id="kit-bar-list"
        title="BarList"
        description="Sell-through and bidding by department: one row each, named, never colour-coded, every row a 44px link to the filtered list. The tick is the house average. Two lines at 640px and below."
      >
        <KitState label="Departments, change on each row, one with no lots closed">
          <ChartCard
            title="Sell-through by department"
            caption="Last 30 days"
            legend={DEPT_LEGEND}
            tableToggle={false}
            Link={Link}
          >
            <BarList
              rows={DEPARTMENT_ROWS}
              houseAverage={71}
              label="Sell-through by department"
              Link={Link}
            />
          </ChartCard>
        </KitState>
        <KitState label="Loading: 40px rows">
          <ChartCard
            title="Sell-through by department"
            caption="Last 30 days"
            legend={DEPT_LEGEND}
            state="loading"
            skeleton="bars"
            skeletonRows={5}
            tableToggle={false}
            Link={Link}
          />
        </KitState>
        <KitState label="Empty and error">
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title="Sell-through by department"
              legend={DEPT_LEGEND}
              state="empty"
              skeleton="bars"
              emptyText="No lots closed yet"
              Link={Link}
            />
            <ChartCard
              title="Sell-through by department"
              legend={DEPT_LEGEND}
              state="error"
              skeleton="bars"
              retry={<Retry />}
              Link={Link}
            />
          </div>
        </KitState>
      </KitSection>

      <KitSection
        id="kit-stage-bars"
        title="StageBars"
        description="Money moving through stages in two groups, one segmented bar each with 2px gaps. Amber appears only on failed payouts, with a warning icon and the reason in words. Every row is a 44px link; any non-zero segment is at least 6px."
      >
        <KitState label="Money pipeline">
          <ChartCard title="Money pipeline" caption="Last 30 days" tableToggle={false} Link={Link}>
            <StageBars groups={PIPELINE} Link={Link} />
          </ChartCard>
        </KitState>
        <KitState label="A tiny amount still shows (6px minimum), and an empty group">
          <ChartCard title="Money pipeline" caption="Last 30 days" tableToggle={false} Link={Link}>
            <StageBars
              Link={Link}
              groups={[
                {
                  id: "tiny",
                  title: "From buyers",
                  rows: [
                    {
                      id: "invoiced",
                      label: "Invoiced",
                      value: pounds(1_200_000),
                      segment: false,
                      href: "#a",
                    },
                    { id: "paid", label: "Paid", value: pounds(1_199_000), href: "#b" },
                    { id: "unpaid", label: "Unpaid", value: pounds(1_000), href: "#c" },
                  ],
                },
                {
                  id: "none",
                  title: "To sellers",
                  rows: [
                    { id: "owed", label: "Owed", value: 0, segment: false, href: "#d" },
                    { id: "paid-out", label: "Paid out", value: 0, href: "#e" },
                    { id: "due", label: "Due", value: 0, href: "#f" },
                  ],
                },
              ]}
            />
          </ChartCard>
        </KitState>
        <KitState label="Loading: 40px rows">
          <ChartCard
            title="Money pipeline"
            caption="Last 30 days"
            state="loading"
            skeleton="stages"
            tableToggle={false}
            Link={Link}
          />
        </KitState>
        <KitState label="Phone readout and the link to the table">
          <p className="m-0 flex items-center gap-1 text-staff-sm text-staff-muted">
            At 640px and below each plot has a two-line readout above it that follows a tap or drag
            <ArrowRight aria-hidden className="size-3.5" />
            see the charts above at 375px.
          </p>
        </KitState>
      </KitSection>
    </>
  );
}
