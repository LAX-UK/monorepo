import type { HomeUrlState } from "@/lib/admin/home/home-url-state";
import { DEPARTMENTS } from "@auction/domain";
import {
  HOME_AGE_BUCKETS,
  HOME_KPI_DEFINITIONS,
  HOME_WAITING_BUCKETS,
  type HomeKpiDefinition,
  type HomeKpiDto,
  type HomeMetricsDto,
  type HomeMetricsPeriod,
  type HomeMetricsSaleRef,
} from "@auction/validators";

/**
 * Realistic, deterministic figures for the Home charts: the kit page, the tests and the
 * screenshots all draw from here. Money is whole pence, as the API sends it. The shape follows
 * the metrics contract (`packages/validators/src/admin-home-metrics.ts`) and nothing else, so a
 * fixture that parses today keeps parsing when the contract grows.
 */

/** Monday 21 December 2026, 14:32 GMT. */
export const HOME_FIXTURE_NOW = new Date("2026-12-21T14:32:00Z");
/** The clerk's evening, after the first lots of tonight's sale have closed. */
export const HOME_FIXTURE_TONIGHT = new Date("2026-12-21T18:52:00Z");

const DAY = 86_400_000;
const pounds = (value: number) => Math.round(value * 100);

/** A small, fixed pseudo-random sequence, so every run draws the same lines. */
function sequence(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function dayKeys(end: Date, count: number, stepDays = 1): string[] {
  return Array.from({ length: count }, (_, index) =>
    dayKey(new Date(end.getTime() - (count - 1 - index) * stepDays * DAY)),
  );
}

/** Daily amounts, then their running total, scaled so the total ends exactly on `total`. */
function runningTo(
  total: number,
  count: number,
  seed: number,
  passThrough?: { index: number; value: number },
): number[] {
  const next = sequence(seed);
  const raw = Array.from({ length: count }, (_, i) => (i % 7 === 3 ? 0.1 : 0.4 + next()));
  const out: number[] = [];
  const split = passThrough ? passThrough.index + 1 : count;
  const head = raw.slice(0, split).reduce((a, b) => a + b, 0);
  const tail = raw.slice(split).reduce((a, b) => a + b, 0);
  const headTotal = passThrough ? passThrough.value : total;
  let run = 0;
  raw.forEach((amount, index) => {
    if (index < split) run += (amount / head) * headTotal;
    else run += (amount / tail) * (total - headTotal);
    out.push(Math.round(run));
  });
  out[count - 1] = total;
  if (passThrough) out[passThrough.index] = passThrough.value;
  return out;
}

/** A wandering series that ends on `end`: for rates, balances and measures. */
function wander(end: number, count: number, seed: number, spread = 0.12): number[] {
  const next = sequence(seed);
  const points = Array.from({ length: count }, (_, i) => {
    const drift = (i - (count - 1)) / Math.max(1, count - 1);
    return end * (1 + drift * 0.08 + (next() - 0.5) * spread);
  });
  points[count - 1] = end;
  return points.map((value) => Math.round(value));
}

export const FIXTURE_SALES: readonly HomeMetricsSaleRef[] = [
  {
    id: "s1",
    title: "Modern and Contemporary Art",
    department: "paintings",
    endedAt: "2026-10-29T19:40:00Z",
  },
  {
    id: "s2",
    title: "Fine Jewellery",
    department: "design-decorative-arts",
    endedAt: "2026-11-05T18:10:00Z",
  },
  {
    id: "s3",
    title: "Rare Books",
    department: "books-manuscripts",
    endedAt: "2026-11-12T17:30:00Z",
  },
  {
    id: "s4",
    title: "Classic Motor Cars",
    department: "motor-cars",
    endedAt: "2026-11-19T16:20:00Z",
  },
  {
    id: "s5",
    title: "Coins and Medals",
    department: "coins-medals",
    endedAt: "2026-11-26T18:00:00Z",
  },
  {
    id: "s6",
    title: "Wristwatches",
    department: "watches-clocks",
    endedAt: "2026-12-08T19:05:00Z",
  },
  { id: "s7", title: "Photography", department: "photography", endedAt: "2026-12-14T18:45:00Z" },
  {
    id: "s8",
    title: "Vintage Watches",
    department: "watches-clocks",
    endedAt: "2026-12-20T20:30:00Z",
  },
];

const LATEST = FIXTURE_SALES[7] as HomeMetricsSaleRef;
const WATCHES_BEFORE = FIXTURE_SALES[5] as HomeMetricsSaleRef;

type KpiFigure = { value: number; before: number };

/** What each KPI reads in the fixture, with the figure it is compared with. */
const FIGURES: Partial<Record<string, KpiFigure>> = {
  hammer_total: { value: pounds(4_860_000), before: pounds(4_120_000) },
  lots_sold: { value: 1_240, before: 1_105 },
  sell_through: { value: 7_410, before: 7_120 },
  unpaid_over_7_days: { value: pounds(86_400), before: pounds(74_300) },
  unpaid_invoices_over_7_days: { value: 12, before: 9 },
  payouts_due: { value: pounds(213_000), before: pounds(189_000) },
  payouts_due_count: { value: 9, before: 7 },
  cash_in: { value: pounds(3_124_000), before: pounds(2_890_000) },
  refunded: { value: pounds(18_400), before: pounds(21_900) },
  bidders_approved: { value: 318, before: 356 },
  bids_per_lot: { value: 412, before: 387 },
  consignments_received: { value: 64, before: 58 },
  lots_published: { value: 212, before: 190 },
  days_to_decide: { value: 42, before: 55 },
  lots_tonight: { value: 180, before: 150 },
  bidders_registered: { value: 324, before: 301 },
  telephone_lines: { value: 14, before: 12 },
  absentee_bids: { value: 612, before: 540 },
  messages_answered: { value: 286, before: 251 },
  reply_time: { value: 38, before: 41 },
  registrations_approved: { value: 412, before: 388 },
  to_dispatch: { value: 42, before: 51 },
  collections_today: { value: 9, before: 12 },
  delivered: { value: 188, before: 171 },
  sale_to_delivered: { value: 124, before: 131 },
  source_of_funds_open: { value: 11, before: 8 },
  aml_matches: { value: 3, before: 3 },
  data_requests_open: { value: 4, before: 6 },
  days_to_clear: { value: 61, before: 48 },
};

const DEFAULT_FIGURE: Record<HomeKpiDefinition["unit"], KpiFigure> = {
  count: { value: 120, before: 104 },
  rate: { value: 6_240, before: 5_810 },
  pence: { value: pounds(412_000), before: pounds(380_000) },
  days: { value: 35, before: 41 },
  ratio: { value: 312, before: 287 },
};

function periodPointCount(period: HomeMetricsPeriod): number {
  return period === "7d" ? 7 : period === "90d" ? 13 : 30;
}

function kpiFixture(
  definition: HomeKpiDefinition,
  state: HomeUrlState,
  now: Date,
  seed: number,
): HomeKpiDto {
  const figure = FIGURES[definition.id] ?? DEFAULT_FIGURE[definition.unit];
  const bySale = state.period === "sale";
  const tonight = definition.window === "tonight";
  const unavailable = "notYetAvailable" in definition && definition.notYetAvailable === true;
  const grain =
    bySale && definition.saleScoped
      ? "sale"
      : tonight
        ? "hour"
        : state.period === "90d"
          ? "week"
          : "day";
  const count = grain === "sale" ? 8 : grain === "hour" ? 12 : periodPointCount(state.period);
  const running = definition.aggregate === "sum";
  const series = unavailable
    ? []
    : running
      ? runningTo(figure.value, count, seed)
      : wander(figure.value, count, seed);
  const at = (index: number) =>
    grain === "sale"
      ? (FIXTURE_SALES[index]?.endedAt ?? "")
      : grain === "hour"
        ? `${dayKey(now)}T${String(7 + index).padStart(2, "0")}`
        : (dayKeys(now, count, grain === "week" ? 7 : 1)[index] ?? "");
  const salesAware = bySale && definition.saleScoped;
  return {
    id: definition.id,
    kind: definition.kind,
    unit: definition.unit,
    riseIsGood: definition.riseIsGood,
    window: tonight
      ? "tonight"
      : definition.window === "now"
        ? "now"
        : bySale
          ? definition.saleScoped
            ? "sale"
            : "last_30_days"
          : "period",
    value: unavailable ? null : figure.value,
    ...(unavailable ? { notYetAvailable: true } : {}),
    comparison: {
      basis:
        definition.kind === "balance"
          ? "balance_30_days_ago"
          : tonight
            ? "previous_day"
            : salesAware
              ? "previous_sale"
              : "previous_period",
      value: unavailable ? null : figure.before,
      ...(salesAware ? { sale: LATEST, previousSale: WATCHES_BEFORE } : {}),
    },
    series: {
      grain,
      cumulative: running,
      points: series.map((value, index) => ({ at: at(index), value })),
    },
  };
}

function salesPerformance(
  state: HomeUrlState,
  now: Date,
): NonNullable<HomeMetricsDto["charts"]["salesPerformance"]> {
  const weekly = state.period === "90d";
  const count = periodPointCount(state.period);
  const current = dayKeys(now, count, weekly ? 7 : 1);
  const previous = dayKeys(
    new Date(now.getTime() - count * (weekly ? 7 : 1) * DAY),
    count,
    weekly ? 7 : 1,
  );
  const total = FIGURES.hammer_total?.value ?? 0;
  const before = FIGURES.hammer_total?.before ?? 0;
  const day12 = state.period === "30d" ? { index: 11, value: pounds(2_104_500) } : undefined;
  const prev12 = state.period === "30d" ? { index: 11, value: pounds(1_738_200) } : undefined;
  const run = runningTo(total, count, 11, day12);
  const prior = runningTo(before, count, 23, prev12);
  const closed = sequence(5);
  const row = (at: string, index: number, value: number) => ({
    at,
    dayNumber: index + 1,
    hammerRunningPence: value,
    salesClosed: index % 5 === 4 ? 0 : 1 + Math.floor(closed() * 3),
  });
  return {
    grain: weekly ? "week" : "day",
    current: current.map((at, index) => row(at, index, run[index] ?? 0)),
    previous: previous.map((at, index) => row(at, index, prior[index] ?? 0)),
    totalPence: total,
    previousTotalPence: before,
  };
}

function departmentRows(): NonNullable<
  HomeMetricsDto["charts"]["sellThroughByDepartment"]
>["rows"] {
  const next = sequence(31);
  return DEPARTMENTS.map((department, index) => {
    if (department.slug === "digital-art" || department.slug === "drawings") {
      return {
        department: department.slug,
        closedLots: 0,
        soldLots: 0,
        sellThroughBps: null,
        previousSellThroughBps: null,
        bidsPerLotHundredths: null,
      };
    }
    const closed = 40 + Math.floor(next() * 260);
    const rate = 4_200 + Math.floor(next() * 5_600);
    return {
      department: department.slug,
      closedLots: closed,
      soldLots: Math.round((closed * rate) / 10_000),
      sellThroughBps: rate,
      previousSellThroughBps: rate + Math.round((next() - 0.5) * 900) + (index % 3 === 0 ? 0 : 0),
      bidsPerLotHundredths: 180 + Math.floor(next() * 520),
    };
  });
}

function ageBuckets<Id extends string>(
  ids: readonly Id[],
  counts: number[],
): Array<{ id: Id; count: number }> {
  return ids.map((id, index) => ({ id, count: counts[index] ?? 0 }));
}

function chartsFixture(state: HomeUrlState, now: Date): HomeMetricsDto["charts"] {
  const count = periodPointCount(state.period === "sale" ? "30d" : state.period);
  const days = dayKeys(now, count, state.period === "90d" ? 7 : 1);
  const cashIn = runningTo(FIGURES.cash_in?.value ?? 0, count, 41);
  const cashOut = runningTo(pounds(2_410_000), count, 42);
  const opened = sequence(61);
  const closed = sequence(62);
  const today = dayKey(now);
  return {
    salesPerformance: salesPerformance(state, now),
    salesColumns: {
      sales: FIXTURE_SALES.map((sale, index) => {
        const lots = 80 + index * 9;
        return {
          sale,
          hammerPence:
            [
              pounds(412_000),
              pounds(286_000),
              pounds(538_000),
              pounds(194_000),
              pounds(655_000),
              pounds(472_000),
              pounds(731_000),
              pounds(4_860_000),
            ][index] ?? 0,
          soldLots: Math.round(lots * 0.72),
          closedLots: lots,
        };
      }),
    },
    sellThroughByDepartment: {
      rows: departmentRows(),
      houseSellThroughBps: 7_400,
      houseBidsPerLotHundredths: 412,
    },
    moneyPipeline: {
      windowDays: 30,
      fromBuyers: {
        invoicedPence: pounds(4_120_300),
        paidPence: pounds(3_118_500),
        unpaidPence: pounds(1_001_800),
      },
      toSellers: {
        owedPence: pounds(3_290_000),
        paidOutPence: pounds(3_023_000),
        duePence: pounds(267_000),
        failedPence: pounds(34_800),
      },
    },
    cashInOut: {
      grain: state.period === "90d" ? "week" : "day",
      cashIn: days.map((at, index) => ({ at, runningPence: cashIn[index] ?? 0 })),
      cashOut: days.map((at, index) => ({ at, runningPence: cashOut[index] ?? 0 })),
    },
    unpaidInvoicesByAge: {
      buckets: HOME_AGE_BUCKETS.map((id, index) => ({
        id,
        count: [14, 9, 12, 6, 3][index] ?? 0,
        pence: pounds([312_000, 154_000, 261_500, 188_300, 86_000][index] ?? 0),
      })),
    },
    sellThroughBySale: {
      sales: FIXTURE_SALES.map((sale, index) => {
        const lots = 60 + index * 7;
        const rate = [6_100, 5_400, 7_800, 4_900, 6_700, 7_200, 6_500, 8_100][index] ?? 0;
        return {
          sale,
          closedLots: lots,
          soldLots: Math.round((lots * rate) / 10_000),
          sellThroughBps: rate,
        };
      }),
    },
    consignmentsFunnel: {
      stages: [
        { id: "received", count: 64 },
        { id: "reviewed", count: 51 },
        { id: "accepted", count: 38 },
        { id: "converted", count: 29 },
      ],
    },
    tonightBidding: {
      slots: Array.from({ length: 16 }, (_, index) => {
        const start = new Date(Date.parse(`${today}T18:00:00Z`) + index * 15 * 60_000);
        const bids =
          [96, 140, 118, 210, 188, 244, 162, 131, 90, 77, 54, 61, 38, 29, 22, 18][index] ?? 0;
        return { startsAt: start.toISOString().replace(".000Z", "Z"), lots: 9 + (index % 4), bids };
      }),
    },
    registrations: {
      grain: "hour",
      points: Array.from({ length: 12 }, (_, index) => ({
        at: `${today}T${String(7 + index).padStart(2, "0")}`,
        runningCount: [2, 5, 9, 14, 22, 31, 40, 49, 58, 66, 71, 78][index] ?? 0,
      })),
    },
    dispatch: {
      grain: "day",
      points: dayKeys(now, 8).map((at, index) => ({
        at,
        dispatched: [7, 11, 4, 15, 9, 3, 0, 6][index] ?? 0,
        booked: [6, 9, 5, 12, 8, 3, 0, 9][index] ?? 0,
      })),
      bookedAhead: dayKeys(new Date(now.getTime() + 7 * DAY), 7).map((at, index) => ({
        at,
        count: [9, 12, 5, 8, 4, 0, 6][index] ?? 0,
      })),
    },
    waitingByAge: { buckets: ageBuckets(HOME_WAITING_BUCKETS, [12, 9, 11, 5, 5]) },
    caseFlow: {
      grain: state.period === "90d" ? "week" : "day",
      points: days.map((at) => ({
        at,
        opened: Math.floor(opened() * 4),
        closed: Math.floor(closed() * 4),
      })),
    },
    openCasesByAge: { buckets: ageBuckets(HOME_AGE_BUCKETS, [5, 4, 3, 2, 1]) },
  };
}

/**
 * The whole metrics answer for a state: every KPI and every chart, as the API would send them to
 * someone who may see everything. The Home model decides which of them a person is shown.
 */
export function homeMetricsFixture(
  state: HomeUrlState,
  { now = HOME_FIXTURE_NOW, generatedAt }: { now?: Date; generatedAt?: Date } = {},
): HomeMetricsDto {
  const bySale = state.period === "sale";
  const count = periodPointCount(state.period);
  const stamp = generatedAt ?? new Date(now.getTime() - 20_000);
  const from = dayKeys(now, count, state.period === "90d" ? 7 : 1)[0] ?? dayKey(now);
  return {
    period: state.period,
    department: state.dept,
    timeZone: "Europe/London",
    generatedAt: stamp.toISOString().replace(".000Z", "Z"),
    window: bySale ? null : { from, to: dayKey(now) },
    ...(bySale ? { sales: { latest: LATEST, previous: WATCHES_BEFORE } } : {}),
    roles: [],
    kpis: HOME_KPI_DEFINITIONS.map((definition, index) =>
      kpiFixture(definition, state, now, 100 + index),
    ),
    charts: chartsFixture(state, now),
  };
}

/** The same answer with nothing in it yet: before the first sale has closed. */
export function homeEmptyMetricsFixture(
  state: HomeUrlState,
  now = HOME_FIXTURE_NOW,
): HomeMetricsDto {
  const full = homeMetricsFixture(state, { now });
  return {
    ...full,
    ...(state.period === "sale" ? { sales: { latest: null, previous: null } } : {}),
    kpis: full.kpis.map((kpi) => ({
      ...kpi,
      value: null,
      comparison: { ...kpi.comparison, value: null },
      series: { ...kpi.series, points: [] },
    })),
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
        rows: DEPARTMENTS.map((department) => ({
          department: department.slug,
          closedLots: 0,
          soldLots: 0,
          sellThroughBps: null,
          previousSellThroughBps: null,
          bidsPerLotHundredths: null,
        })),
        houseSellThroughBps: null,
        houseBidsPerLotHundredths: null,
      },
      moneyPipeline: {
        windowDays: 30,
        fromBuyers: { invoicedPence: 0, paidPence: 0, unpaidPence: 0 },
        toSellers: { owedPence: 0, paidOutPence: 0, duePence: 0, failedPence: 0 },
      },
      cashInOut: { grain: "day", cashIn: [], cashOut: [] },
      unpaidInvoicesByAge: { buckets: HOME_AGE_BUCKETS.map((id) => ({ id, count: 0, pence: 0 })) },
      sellThroughBySale: { sales: [] },
      consignmentsFunnel: {
        stages: [
          { id: "received", count: 0 },
          { id: "reviewed", count: 0 },
          { id: "accepted", count: 0 },
          { id: "converted", count: 0 },
        ],
      },
      tonightBidding: { slots: [] },
      registrations: { grain: "day", points: [] },
      dispatch: { grain: "day", points: [], bookedAhead: [] },
      waitingByAge: { buckets: ageBuckets(HOME_WAITING_BUCKETS, [0, 0, 0, 0, 0]) },
      caseFlow: { grain: "day", points: [] },
      openCasesByAge: { buckets: ageBuckets(HOME_AGE_BUCKETS, [0, 0, 0, 0, 0]) },
    },
  };
}
