import { DEPARTMENTS } from "@auction/domain";
import type {
  HomeFlowKind,
  HomeFlowRow,
  HomeInterval,
  HomeIntervalKind,
  HomeSaleResult,
  HomeSaleRow,
  IAdminHomeMetricsReader,
} from "@auction/persistence/interfaces";
import type { StaffRoles } from "@auction/types";
import {
  HOME_ALL_DEPARTMENTS,
  HOME_METRICS_TIME_ZONE,
  type HomeChartId,
  type HomeKpiDefinition,
  type HomeKpiDto,
  type HomeMetricsCharts,
  type HomeMetricsDto,
  type HomeMetricsPeriod,
  type HomeMetricsPlan,
  type HomeMetricsSaleRef,
  type HomeSeries,
  homeKpiDefinition,
  planHomeMetrics,
} from "@auction/validators";
import {
  type HomeBucket,
  type HomePeriodWindow,
  buildPeriodWindows,
  buildTonightWindow,
  daysAgo,
  nextDays,
} from "./home-metrics-window.js";

/** Five minutes: the same figures are served to everyone with the same roles, period and department. */
export const HOME_METRICS_CACHE_SECONDS = 300;
const CACHE_PREFIX = "admin:home-metrics:v1";

export interface IHomeMetricsCache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
}

type Agg = { n: number; m: number; total: number };
const ZERO: Agg = { n: 0, m: 0, total: 0 };
type Aggs = Partial<Record<HomeFlowKind, Agg>>;
type Chunks = Map<string, Agg>;

const bps = (part: number, whole: number): number | null =>
  whole > 0 ? Math.round((part * 10_000) / whole) : null;
const mean = (a: Agg | undefined): number | null =>
  a && a.m > 0 ? Math.round(a.total / a.m) : null;

type FlowSpec = { kinds: HomeFlowKind[]; measure: (a: Aggs) => number | null };

const FLOW_SPECS: Record<string, FlowSpec> = {
  hammer_total: { kinds: ["lots_sold"], measure: (a) => (a.lots_sold ?? ZERO).total },
  lots_sold: { kinds: ["lots_sold"], measure: (a) => (a.lots_sold ?? ZERO).n },
  sell_through: {
    kinds: ["lots_sold", "lots_closed"],
    measure: (a) => bps((a.lots_sold ?? ZERO).n, (a.lots_closed ?? ZERO).n),
  },
  cash_in: { kinds: ["cash_in"], measure: (a) => (a.cash_in ?? ZERO).total },
  cash_out: { kinds: ["cash_out"], measure: (a) => (a.cash_out ?? ZERO).total },
  registrations: { kinds: ["registrations"], measure: (a) => (a.registrations ?? ZERO).n },
  registrations_tonight: {
    kinds: ["registrations"],
    measure: (a) => (a.registrations ?? ZERO).n,
  },
  consignments_received: {
    kinds: ["consignments_received"],
    measure: (a) => (a.consignments_received ?? ZERO).n,
  },
  lots_tonight: { kinds: ["lots_ending"], measure: (a) => (a.lots_ending ?? ZERO).n },
  bids_tonight: { kinds: ["bids"], measure: (a) => (a.bids ?? ZERO).n },
  bidders_tonight: {
    kinds: ["bidders_first_seen"],
    measure: (a) => (a.bidders_first_seen ?? ZERO).n,
  },
  dispatched: { kinds: ["dispatched"], measure: (a) => (a.dispatched ?? ZERO).n },
  days_to_dispatch: { kinds: ["dispatched"], measure: (a) => mean(a.dispatched) },
  cases_opened: { kinds: ["cases_opened"], measure: (a) => (a.cases_opened ?? ZERO).n },
  cases_closed: { kinds: ["cases_closed"], measure: (a) => (a.cases_closed ?? ZERO).n },
  days_to_clear: { kinds: ["cases_closed"], measure: (a) => mean(a.cases_closed) },
};

type BalanceSpec = { interval: HomeIntervalKind; offsetDays: number; measure: "count" | "amount" };

const BALANCE_SPECS: Record<string, BalanceSpec> = {
  unpaid_over_7_days: { interval: "unpaid_invoices", offsetDays: 7, measure: "amount" },
  unpaid_invoices_over_7_days: { interval: "unpaid_invoices", offsetDays: 7, measure: "count" },
  payouts_due: { interval: "payouts_due", offsetDays: 0, measure: "amount" },
  payouts_due_count: { interval: "payouts_due", offsetDays: 0, measure: "count" },
  to_dispatch: { interval: "to_dispatch", offsetDays: 0, measure: "count" },
  waiting_over_7_days: { interval: "to_dispatch", offsetDays: 7, measure: "count" },
  open_cases: { interval: "open_cases", offsetDays: 0, measure: "count" },
  consignments_in_review: { interval: "consignments_in_review", offsetDays: 0, measure: "count" },
};

const DAY_MS = 86_400_000;

/** Counted from the start, so a balance at `t` is what was open then (after any offset). */
function balanceAt(intervals: readonly HomeInterval[], spec: BalanceSpec, t: Date): number {
  let total = 0;
  for (const it of intervals) {
    const opens = it.start.getTime() + spec.offsetDays * DAY_MS;
    if (opens > t.getTime()) continue;
    if (it.end && it.end.getTime() <= t.getTime()) continue;
    total += spec.measure === "count" ? 1 : it.amount;
  }
  return total;
}

function sumRows(rows: Map<string, Agg>, keys: readonly string[]): Agg {
  const out = { ...ZERO };
  for (const key of keys) {
    const a = rows.get(key);
    if (!a) continue;
    out.n += a.n;
    out.m += a.m;
    out.total += a.total;
  }
  return out;
}

function toRef(s: HomeSaleRow): HomeMetricsSaleRef {
  return { id: s.id, title: s.title, department: s.department, endedAt: s.endedAt.toISOString() };
}

const AGE_DAYS = [
  { id: "d0_7", max: 7 },
  { id: "d8_14", max: 14 },
  { id: "d15_30", max: 30 },
  { id: "d31_60", max: 60 },
  { id: "d61_plus", max: Number.POSITIVE_INFINITY },
] as const;

const WAIT_DAYS = [
  { id: "d0_1", max: 1 },
  { id: "d2_3", max: 3 },
  { id: "d4_7", max: 7 },
  { id: "d8_14", max: 14 },
  { id: "d15_plus", max: Number.POSITIVE_INFINITY },
] as const;

/** Whole days between an instant and now, rounded down. */
const ageInDays = (from: Date, now: Date) =>
  Math.max(0, Math.floor((now.getTime() - from.getTime()) / DAY_MS));

/**
 * The numbers behind the Bid admin home. What is worked out follows the caller's roles alone
 * (`planHomeMetrics`), so money is never read for someone without `finance.read`, and the answer
 * is cached for five minutes per set of roles, period and department.
 */
export class AdminHomeMetricsService {
  constructor(
    private readonly reader: IAdminHomeMetricsReader,
    private readonly cache: IHomeMetricsCache | null,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getMetrics(input: {
    staffRoles: StaffRoles;
    period: HomeMetricsPeriod;
    department: string;
  }): Promise<HomeMetricsDto> {
    const plan = planHomeMetrics(input.staffRoles);
    const key = `${CACHE_PREFIX}:${plan.roles.join("+") || "none"}:${input.period}:${input.department}`;
    const cached = await this.readCache(key);
    if (cached) return cached;

    const dto = await new Computation(
      this.reader,
      plan,
      input.period,
      input.department === HOME_ALL_DEPARTMENTS ? null : input.department,
      this.now(),
    ).run();
    assertMoneyRule(dto, plan);
    await this.writeCache(key, dto);
    return dto;
  }

  private async readCache(key: string): Promise<HomeMetricsDto | null> {
    if (!this.cache) return null;
    try {
      const raw = await this.cache.get(key);
      return raw ? (JSON.parse(raw) as HomeMetricsDto) : null;
    } catch {
      return null;
    }
  }

  private async writeCache(key: string, dto: HomeMetricsDto): Promise<void> {
    if (!this.cache) return;
    try {
      await this.cache.set(key, JSON.stringify(dto), HOME_METRICS_CACHE_SECONDS);
    } catch {
      // A cache that is down only costs a recompute.
    }
  }
}

/**
 * The last line of the money rule: whatever the builders did, a caller without `finance.read`
 * gets no amount. Money fields all end in `Pence` and money KPIs have the unit "pence".
 */
export function assertMoneyRule(dto: HomeMetricsDto, plan: HomeMetricsPlan): void {
  if (plan.money) return;
  const walk = (value: unknown, path: string): void => {
    if (Array.isArray(value)) {
      value.forEach((v, i) => walk(v, `${path}[${i}]`));
    } else if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) {
        if (/Pence$/.test(k) || (k === "unit" && v === "pence")) {
          throw new Error(`Money leaked to a caller without finance.read at ${path}.${k}`);
        }
        walk(v, `${path}.${k}`);
      }
    }
  };
  walk(dto, "metrics");
}

class Computation {
  private readonly memo = new Map<string, Promise<unknown>>();
  private readonly departmentFilter: string | null;
  private readonly slugs = DEPARTMENTS.map((d) => d.slug);

  constructor(
    private readonly reader: IAdminHomeMetricsReader,
    private readonly plan: HomeMetricsPlan,
    private readonly period: HomeMetricsPeriod,
    department: string | null,
    private readonly now: Date,
  ) {
    this.departmentFilter = department;
  }

  private once<T>(key: string, make: () => Promise<T>): Promise<T> {
    let p = this.memo.get(key) as Promise<T> | undefined;
    if (!p) {
      p = make();
      this.memo.set(key, p);
    }
    return p;
  }

  private dept(scoped: boolean): string | null {
    return scoped ? this.departmentFilter : null;
  }

  // ---- flows ------------------------------------------------------------------------------

  private flowChunks(
    kind: HomeFlowKind,
    range: { start: Date; end: Date },
    grain: "day" | "hour",
    department: string | null,
    saleId?: string,
  ): Promise<Chunks> {
    const key = `flow|${kind}|${range.start.getTime()}|${range.end.getTime()}|${grain}|${department}|${saleId ?? ""}`;
    return this.once(key, async () => {
      const rows: HomeFlowRow[] = await this.reader.flow({
        kind,
        range,
        grain,
        department,
        saleId,
      });
      return new Map(rows.map((r) => [r.bucket, { n: r.n, m: r.m, total: r.total }]));
    });
  }

  private async aggsFor(
    kinds: readonly HomeFlowKind[],
    range: { start: Date; end: Date },
    grain: "day" | "hour",
    department: string | null,
    saleId?: string,
  ): Promise<Map<HomeFlowKind, Chunks>> {
    const entries = await Promise.all(
      kinds.map(
        async (k) => [k, await this.flowChunks(k, range, grain, department, saleId)] as const,
      ),
    );
    return new Map(entries);
  }

  private static allKeys(by: Map<HomeFlowKind, Chunks>): string[] {
    return [...new Set([...by.values()].flatMap((rows) => [...rows.keys()]))];
  }

  private static aggsOver(by: Map<HomeFlowKind, Chunks>, keys: readonly string[]): Aggs {
    const out: Aggs = {};
    for (const [kind, rows] of by) out[kind] = sumRows(rows, keys);
    return out;
  }

  /** A flow over `current` (and the comparison window), with its series. */
  private async periodFlow(
    def: HomeKpiDefinition,
    current: HomePeriodWindow,
    previous: HomePeriodWindow,
    windowLabel: HomeKpiDto["window"],
  ): Promise<HomeKpiDto> {
    const spec = FLOW_SPECS[def.id] as FlowSpec;
    const span = { start: previous.range.start, end: current.range.end };
    const by = await this.aggsFor(spec.kinds, span, "day", this.dept(def.departmentScoped));
    const value = spec.measure(Computation.aggsOver(by, current.dayKeys));
    const comparison = spec.measure(Computation.aggsOver(by, previous.dayKeys));
    return this.kpi(def, windowLabel, value, "previous_period", comparison, {
      grain: current.grain,
      cumulative: def.aggregate === "sum",
      points: this.flowPoints(def, spec, by, current.buckets),
    });
  }

  private flowPoints(
    def: HomeKpiDefinition,
    spec: FlowSpec,
    by: Map<HomeFlowKind, Chunks>,
    buckets: readonly HomeBucket[],
  ): HomeSeries["points"] {
    let running = 0;
    return buckets.map((b) => {
      const v = spec.measure(Computation.aggsOver(by, b.sourceKeys));
      if (def.aggregate !== "sum") return { at: b.key, value: v };
      running += v ?? 0;
      return { at: b.key, value: running };
    });
  }

  private async tonightFlow(def: HomeKpiDefinition): Promise<HomeKpiDto> {
    const spec = FLOW_SPECS[def.id] as FlowSpec;
    const t = buildTonightWindow(this.now);
    const [today, before] = await Promise.all([
      this.aggsFor(spec.kinds, t.range, "hour", null),
      this.aggsFor(spec.kinds, t.previous, "day", null),
    ]);
    const value = spec.measure(Computation.aggsOver(today, Computation.allKeys(today)));
    const comparison = spec.measure(Computation.aggsOver(before, Computation.allKeys(before)));
    return this.kpi(def, "tonight", value, "previous_day", comparison, {
      grain: "hour",
      cumulative: true,
      points: this.flowPoints(def, spec, today, t.buckets),
    });
  }

  // ---- balances ---------------------------------------------------------------------------

  private intervalsFor(
    kind: HomeIntervalKind,
    from: Date,
    department: string | null,
  ): Promise<HomeInterval[]> {
    return this.once(`iv|${kind}|${from.getTime()}|${department}`, () =>
      this.reader.intervals({ kind, from, to: this.now, department }),
    );
  }

  private async balance(def: HomeKpiDefinition, sampling: HomePeriodWindow): Promise<HomeKpiDto> {
    const spec = BALANCE_SPECS[def.id] as BalanceSpec;
    const thirtyAgo = daysAgo(this.now, 30);
    const earliest = new Date(
      Math.min(thirtyAgo.getTime(), sampling.buckets[0]?.readAt.getTime() ?? thirtyAgo.getTime()),
    );
    const intervals = await this.intervalsFor(
      spec.interval,
      earliest,
      this.dept(def.departmentScoped),
    );
    return this.kpi(
      def,
      "now",
      balanceAt(intervals, spec, this.now),
      "balance_30_days_ago",
      balanceAt(intervals, spec, thirtyAgo),
      {
        grain: sampling.grain,
        cumulative: false,
        points: sampling.buckets.map((b) => ({
          at: b.key,
          value: balanceAt(intervals, spec, b.readAt),
        })),
      },
    );
  }

  // ---- By sale ----------------------------------------------------------------------------

  private closedSales(limit: number): Promise<HomeSaleRow[]> {
    return this.once(`sales|${this.departmentFilter}|${limit}`, () =>
      this.reader.closedSales({
        department: this.departmentFilter,
        departments: this.slugs,
        limit,
      }),
    );
  }

  private async saleScoped(def: HomeKpiDefinition): Promise<HomeKpiDto> {
    const sales = await this.closedSales(8);
    const ids = sales.map((s) => s.id);
    const [results, registrations] = await Promise.all([
      this.once(`results|${ids.join(",")}`, () => this.reader.lotResultsBySale(ids)),
      def.id === "registrations"
        ? this.once(`regs|${ids.join(",")}`, () => this.reader.registrationsBySale(ids))
        : Promise.resolve(new Map<string, number>()),
    ]);
    const byId = new Map(results.map((r) => [r.saleId, r]));
    const measure = (s: HomeSaleRow): number | null => {
      const r: HomeSaleResult = byId.get(s.id) ?? {
        saleId: s.id,
        closedLots: 0,
        soldLots: 0,
        hammerPence: 0,
        bids: 0,
      };
      switch (def.id) {
        case "hammer_total":
          return r.hammerPence;
        case "lots_sold":
          return r.soldLots;
        case "sell_through":
          return bps(r.soldLots, r.closedLots);
        default:
          return registrations.get(s.id) ?? 0;
      }
    };
    const latest = sales[0];
    const previous = sales[1];
    const dto = this.kpi(
      def,
      "sale",
      latest ? measure(latest) : null,
      "previous_sale",
      previous ? measure(previous) : null,
      {
        grain: "sale",
        cumulative: false,
        points: [...sales].reverse().map((s) => ({
          at: s.endedAt.toISOString(),
          saleId: s.id,
          value: measure(s),
        })),
      },
    );
    if (latest) dto.comparison.sale = toRef(latest);
    if (previous) dto.comparison.previousSale = toRef(previous);
    return dto;
  }

  private kpi(
    def: HomeKpiDefinition,
    window: HomeKpiDto["window"],
    value: number | null,
    basis: HomeKpiDto["comparison"]["basis"],
    comparison: number | null,
    series: HomeSeries,
  ): HomeKpiDto {
    return {
      id: def.id,
      kind: def.kind,
      unit: def.unit,
      riseIsGood: def.riseIsGood,
      window,
      value,
      comparison: { basis, value: comparison },
      series,
    };
  }

  private async buildKpi(id: string): Promise<HomeKpiDto> {
    const def = homeKpiDefinition(id);
    if (def.window === "tonight") return this.tonightFlow(def);
    if (def.kind === "balance") {
      return this.balance(
        def,
        buildPeriodWindows(this.period === "90d" ? 90 : this.period === "7d" ? 7 : 30, this.now)
          .current,
      );
    }
    if (this.period === "sale") {
      if (def.saleScoped) return this.saleScoped(def);
      const { current, previous } = buildPeriodWindows(30, this.now);
      return this.periodFlow(def, current, previous, "last_30_days");
    }
    const days = this.period === "7d" ? 7 : this.period === "90d" ? 90 : 30;
    const { current, previous } = buildPeriodWindows(days, this.now);
    return this.periodFlow(def, current, previous, "period");
  }

  /** The window the period shows; By sale charts that are not about a sale use the last 30 days. */
  private periodWindows() {
    const days = this.period === "7d" ? 7 : this.period === "90d" ? 90 : 30;
    return buildPeriodWindows(days, this.now);
  }

  // ---- charts -----------------------------------------------------------------------------

  private async chart(id: HomeChartId, charts: HomeMetricsCharts): Promise<void> {
    const { current, previous } = this.periodWindows();
    const inSale = this.period === "sale";
    switch (id) {
      case "salesPerformance": {
        if (inSale) return;
        charts.salesPerformance = await this.salesPerformance(current, previous);
        return;
      }
      case "salesColumns": {
        if (!inSale) return;
        const sales = (await this.closedSales(8)).slice().reverse();
        const results = await this.once(`results|${sales.map((s) => s.id).join(",")}`, () =>
          this.reader.lotResultsBySale(sales.map((s) => s.id)),
        );
        const byId = new Map(results.map((r) => [r.saleId, r]));
        charts.salesColumns = {
          sales: sales.map((s) => ({
            sale: toRef(s),
            hammerPence: byId.get(s.id)?.hammerPence ?? 0,
            soldLots: byId.get(s.id)?.soldLots ?? 0,
            closedLots: byId.get(s.id)?.closedLots ?? 0,
          })),
        };
        return;
      }
      case "sellThroughByDepartment":
        charts.sellThroughByDepartment = await this.sellThroughByDepartment(current, previous);
        return;
      case "moneyPipeline": {
        const w = buildPeriodWindows(30, this.now).current;
        const p = await this.reader.pipeline(w.range);
        charts.moneyPipeline = {
          windowDays: 30,
          fromBuyers: {
            invoicedPence: p.invoicedPence,
            paidPence: p.paidPence,
            unpaidPence: Math.max(0, p.invoicedPence - p.paidPence),
          },
          toSellers: {
            owedPence: p.owedPence,
            paidOutPence: p.paidOutPence,
            duePence: Math.max(0, p.owedPence - p.paidOutPence),
            failedPence: p.failedPence,
          },
        };
        return;
      }
      case "cashInOut": {
        const w = inSale ? buildPeriodWindows(30, this.now) : { current, previous };
        const span = { start: w.current.range.start, end: w.current.range.end };
        const [inRows, outRows] = await Promise.all([
          this.flowChunks("cash_in", span, "day", null),
          this.flowChunks("cash_out", span, "day", null),
        ]);
        const running = (rows: Chunks) => {
          let total = 0;
          return w.current.buckets.map((b) => {
            total += sumRows(rows, b.sourceKeys).total;
            return { at: b.key, runningPence: total };
          });
        };
        charts.cashInOut = {
          grain: w.current.grain,
          cashIn: running(inRows),
          cashOut: running(outRows),
        };
        return;
      }
      case "unpaidInvoicesByAge": {
        const iv = await this.intervalsFor("unpaid_invoices", this.now, null);
        const buckets = AGE_DAYS.map((b) => ({ id: b.id, count: 0, pence: 0 }));
        for (const it of iv) {
          if (it.start.getTime() > this.now.getTime()) continue;
          if (it.end && it.end.getTime() <= this.now.getTime()) continue;
          const age = ageInDays(it.start, this.now);
          const slot = buckets[AGE_DAYS.findIndex((b) => age <= b.max)];
          if (slot) {
            slot.count += 1;
            slot.pence += it.amount;
          }
        }
        charts.unpaidInvoicesByAge = { buckets };
        return;
      }
      case "sellThroughBySale": {
        const sales = (await this.closedSales(8)).slice().reverse();
        const results = await this.once(`results|${sales.map((s) => s.id).join(",")}`, () =>
          this.reader.lotResultsBySale(sales.map((s) => s.id)),
        );
        const byId = new Map(results.map((r) => [r.saleId, r]));
        charts.sellThroughBySale = {
          sales: sales.map((s) => {
            const r = byId.get(s.id);
            return {
              sale: toRef(s),
              closedLots: r?.closedLots ?? 0,
              soldLots: r?.soldLots ?? 0,
              sellThroughBps: bps(r?.soldLots ?? 0, r?.closedLots ?? 0),
            };
          }),
        };
        return;
      }
      case "consignmentsFunnel": {
        const range = (inSale ? buildPeriodWindows(30, this.now).current : current).range;
        const f = await this.reader.consignmentFunnel({ range, department: this.departmentFilter });
        charts.consignmentsFunnel = {
          stages: [
            { id: "received", count: f.received },
            { id: "reviewed", count: f.reviewed },
            { id: "accepted", count: f.accepted },
            { id: "converted", count: f.converted },
          ],
        };
        return;
      }
      case "tonightBidding": {
        const t = buildTonightWindow(this.now);
        const slots = await this.reader.closingSlots(t.range);
        charts.tonightBidding = {
          slots: slots.map((s) => ({
            startsAt: s.startsAt.toISOString(),
            lots: s.lots,
            bids: s.bids,
          })),
        };
        return;
      }
      case "registrations": {
        if (this.plan.kpiIds.includes("registrations_tonight")) {
          const t = buildTonightWindow(this.now);
          const rows = await this.flowChunks("registrations", t.range, "hour", null);
          let total = 0;
          charts.registrations = {
            grain: "hour",
            points: t.buckets.map((b) => {
              total += sumRows(rows, b.sourceKeys).n;
              return { at: b.key, runningCount: total };
            }),
          };
          return;
        }
        const w = inSale ? buildPeriodWindows(30, this.now).current : current;
        const rows = await this.flowChunks("registrations", w.range, "day", null);
        let total = 0;
        charts.registrations = {
          grain: w.grain,
          points: w.buckets.map((b) => {
            total += sumRows(rows, b.sourceKeys).n;
            return { at: b.key, runningCount: total };
          }),
        };
        return;
      }
      case "dispatch": {
        const w = inSale ? buildPeriodWindows(30, this.now).current : current;
        const ahead = nextDays(this.now, 7);
        const [done, booked, bookedAheadRows] = await Promise.all([
          this.flowChunks("dispatched", w.range, "day", null),
          this.flowChunks("collections_booked", w.range, "day", null),
          this.flowChunks("collections_booked", ahead.range, "day", null),
        ]);
        charts.dispatch = {
          grain: w.grain,
          points: w.buckets.map((b) => ({
            at: b.key,
            dispatched: sumRows(done, b.sourceKeys).n,
            booked: sumRows(booked, b.sourceKeys).n,
          })),
          bookedAhead: ahead.keys.map((k) => ({ at: k, count: bookedAheadRows.get(k)?.n ?? 0 })),
        };
        return;
      }
      case "waitingByAge": {
        const iv = await this.intervalsFor("to_dispatch", this.now, null);
        const buckets = WAIT_DAYS.map((b) => ({ id: b.id, count: 0 }));
        for (const it of iv) {
          if (it.start.getTime() > this.now.getTime()) continue;
          if (it.end && it.end.getTime() <= this.now.getTime()) continue;
          const age = ageInDays(it.start, this.now);
          const slot = buckets[WAIT_DAYS.findIndex((b) => age <= b.max)];
          if (slot) slot.count += 1;
        }
        charts.waitingByAge = { buckets };
        return;
      }
      case "caseFlow": {
        const w = inSale ? buildPeriodWindows(30, this.now).current : current;
        const [opened, closed] = await Promise.all([
          this.flowChunks("cases_opened", w.range, "day", null),
          this.flowChunks("cases_closed", w.range, "day", null),
        ]);
        charts.caseFlow = {
          grain: w.grain,
          points: w.buckets.map((b) => ({
            at: b.key,
            opened: sumRows(opened, b.sourceKeys).n,
            closed: sumRows(closed, b.sourceKeys).n,
          })),
        };
        return;
      }
      case "openCasesByAge": {
        const iv = await this.intervalsFor("open_cases", this.now, null);
        const buckets = AGE_DAYS.map((b) => ({ id: b.id, count: 0 }));
        for (const it of iv) {
          if (it.start.getTime() > this.now.getTime()) continue;
          if (it.end && it.end.getTime() <= this.now.getTime()) continue;
          const age = ageInDays(it.start, this.now);
          const slot = buckets[AGE_DAYS.findIndex((b) => age <= b.max)];
          if (slot) slot.count += 1;
        }
        charts.openCasesByAge = { buckets };
        return;
      }
    }
  }

  private async salesPerformance(
    current: HomePeriodWindow,
    previous: HomePeriodWindow,
  ): Promise<NonNullable<HomeMetricsCharts["salesPerformance"]>> {
    const span = { start: previous.range.start, end: current.range.end };
    const dept = this.departmentFilter;
    const [sold, sales] = await Promise.all([
      this.flowChunks("lots_sold", span, "day", dept),
      this.flowChunks("sales_closed", span, "day", dept),
    ]);
    const build = (w: HomePeriodWindow) => {
      let running = 0;
      return w.buckets.map((b, i) => {
        running += sumRows(sold, b.sourceKeys).total;
        return {
          at: b.key,
          dayNumber: i + 1,
          hammerRunningPence: running,
          salesClosed: sumRows(sales, b.sourceKeys).n,
        };
      });
    };
    const cur = build(current);
    const prev = build(previous);
    return {
      grain: current.grain,
      current: cur,
      previous: prev,
      totalPence: cur[cur.length - 1]?.hammerRunningPence ?? 0,
      previousTotalPence: prev[prev.length - 1]?.hammerRunningPence ?? 0,
    };
  }

  private async sellThroughByDepartment(
    current: HomePeriodWindow,
    previous: HomePeriodWindow,
  ): Promise<NonNullable<HomeMetricsCharts["sellThroughByDepartment"]>> {
    const rate = (sold: number, closed: number) => bps(sold, closed);
    const perLot = (bids: number, closed: number) =>
      closed > 0 ? Math.round((bids * 100) / closed) : null;

    if (this.period === "sale") {
      const sales = await this.reader.closedSalesPerDepartment({
        departments: this.slugs,
        perDepartment: 2,
      });
      const ids = sales.map((s) => s.id);
      const results = await this.once(`results|${ids.join(",")}`, () =>
        this.reader.lotResultsBySale(ids),
      );
      const byId = new Map(results.map((r) => [r.saleId, r]));
      let houseSold = 0;
      let houseClosed = 0;
      let houseBids = 0;
      const rows = DEPARTMENTS.map((d) => {
        const own = sales.filter((s) => s.department === d.slug);
        const latest = own[0];
        const before = own[1];
        const r = latest ? byId.get(latest.id) : undefined;
        const p = before ? byId.get(before.id) : undefined;
        houseSold += r?.soldLots ?? 0;
        houseClosed += r?.closedLots ?? 0;
        houseBids += r?.bids ?? 0;
        return {
          department: d.slug,
          closedLots: r?.closedLots ?? 0,
          soldLots: r?.soldLots ?? 0,
          sellThroughBps: rate(r?.soldLots ?? 0, r?.closedLots ?? 0),
          previousSellThroughBps: p ? rate(p.soldLots, p.closedLots) : null,
          bidsPerLotHundredths: perLot(r?.bids ?? 0, r?.closedLots ?? 0),
          ...(latest ? { sale: toRef(latest) } : {}),
        };
      });
      return {
        rows,
        houseSellThroughBps: rate(houseSold, houseClosed),
        houseBidsPerLotHundredths: perLot(houseBids, houseClosed),
      };
    }

    const [now, before] = await Promise.all([
      this.once(`dept|${current.range.start.getTime()}|${current.range.end.getTime()}`, () =>
        this.reader.departmentResults({ range: current.range, departments: this.slugs }),
      ),
      this.once(`dept|${previous.range.start.getTime()}|${previous.range.end.getTime()}`, () =>
        this.reader.departmentResults({ range: previous.range, departments: this.slugs }),
      ),
    ]);
    const of = (rows: typeof now, slug: string) => rows.find((r) => r.department === slug);
    const sum = (rows: typeof now, field: "soldLots" | "closedLots" | "bids") =>
      rows.reduce((t, r) => t + r[field], 0);
    return {
      rows: DEPARTMENTS.map((d) => {
        const r = of(now, d.slug);
        const p = of(before, d.slug);
        return {
          department: d.slug,
          closedLots: r?.closedLots ?? 0,
          soldLots: r?.soldLots ?? 0,
          sellThroughBps: rate(r?.soldLots ?? 0, r?.closedLots ?? 0),
          previousSellThroughBps: p ? rate(p.soldLots, p.closedLots) : null,
          bidsPerLotHundredths: perLot(r?.bids ?? 0, r?.closedLots ?? 0),
        };
      }),
      houseSellThroughBps: rate(sum(now, "soldLots"), sum(now, "closedLots")),
      houseBidsPerLotHundredths: perLot(sum(now, "bids"), sum(now, "closedLots")),
    };
  }

  // ---- the whole answer --------------------------------------------------------------------

  async run(): Promise<HomeMetricsDto> {
    const inSale = this.period === "sale";
    const charts: HomeMetricsCharts = {};
    const [kpis] = await Promise.all([
      Promise.all(this.plan.kpiIds.map((id) => this.buildKpi(id))),
      Promise.all(this.plan.chartIds.map((id) => this.chart(id, charts))),
    ]);
    const window = inSale
      ? null
      : (() => {
          const { current } = this.periodWindows();
          return {
            from: current.dayKeys[0] as string,
            to: current.dayKeys[current.dayKeys.length - 1] as string,
          };
        })();
    let sales: HomeMetricsDto["sales"];
    if (inSale) {
      const two = await this.closedSales(8);
      sales = {
        latest: two[0] ? toRef(two[0]) : null,
        previous: two[1] ? toRef(two[1]) : null,
      };
    }
    return {
      period: this.period,
      department: this.departmentFilter ?? HOME_ALL_DEPARTMENTS,
      timeZone: HOME_METRICS_TIME_ZONE,
      generatedAt: this.now.toISOString(),
      window,
      ...(sales ? { sales } : {}),
      roles: this.plan.roleKpis.map((r) => ({ role: r.role, kpiIds: r.kpiIds })),
      kpis,
      charts,
    };
  }
}
