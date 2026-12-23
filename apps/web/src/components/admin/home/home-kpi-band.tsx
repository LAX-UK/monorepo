import type { HomeLoad } from "@/lib/admin/home/home-load";
import type { HomeKpiBandBlock } from "@/lib/admin/home/home-model";
import type { HomeKpiEntry } from "@/lib/admin/home/home-registry";
import { buildHomeHref } from "@/lib/admin/home/home-url-state";
import type { HomeUrlState } from "@/lib/admin/home/home-url-state";
import { LONDON_TIME_ZONE, addCalendarKeyDays, dayKey } from "@auction/datetime";
import { formatStaffTime } from "@auction/staff-ui";
import { StaffKpiTile, metricChange } from "@auction/staff-ui/charts";
import type { MetricDefinition } from "@auction/staff-ui/charts";
import { PlainLink } from "@auction/ui/lax/link";
import type { LinkComponent } from "@auction/ui/lax/link";
import { Skeleton } from "@auction/ui/lax/skeleton";
import type { HomeKpiDto, HomeMetricsDto, HomeMetricsSaleRef } from "@auction/validators";
import { withAtgNote } from "./home-chart-shared";
import {
  buildHomeMetrics,
  dayLabel,
  departmentLabel,
  periodDays,
  plainValue,
  tickLabel,
} from "./home-format";
import { type HomeFreshness, HomeFreshnessCaption, staleSince } from "./home-freshness";
import { homeKpiHref } from "./home-links";
import { HomePeriodSwitch } from "./home-period-switch";
import { HomeRetry } from "./home-retry";

/**
 * The Performance band (H8): one fixed 112px tile per KPI, the one period switch (H9) and a
 * caption that says what the figures cover. Every state keeps the band's height: loading is
 * four tile skeletons, a failed first load is four tiles that say "Couldn't load" with Try
 * again, and a person who may not see the band never gets one (the block is absent).
 */

export type HomeBandProps = {
  block: Pick<HomeKpiBandBlock, "label" | "tiles" | "periodSwitch">;
  state: HomeUrlState;
  /** "Now", fixed for tests and screenshots; the page leaves it out. */
  now?: Date;
  /** For anything that leaves Home: the tiles. */
  Link?: LinkComponent;
  /** For a change that stays on Home: the period switch and Try again. */
  StateLink?: LinkComponent;
  freshness?: HomeFreshness;
};

const TILES = "grid grid-cols-2 gap-4 lg:grid-cols-4";
const HEADING_ID = "home-performance";

/** What the figures cover, in words (copy table: "Performance band" and "By sale caption"). */
export function bandCaption(
  state: HomeUrlState,
  periodSwitch: boolean,
  sales: { latest: HomeMetricsSaleRef | null; previous: HomeMetricsSaleRef | null } | undefined,
  includesAtg?: boolean,
): string | null {
  const caption = bandCaptionBase(state, periodSwitch, sales);
  return caption && periodSwitch ? withAtgNote(caption, includesAtg) : caption;
}

function bandCaptionBase(
  state: HomeUrlState,
  periodSwitch: boolean,
  sales: { latest: HomeMetricsSaleRef | null; previous: HomeMetricsSaleRef | null } | undefined,
): string | null {
  if (!periodSwitch) return "Tonight · balances as of now";
  if (state.period === "sale") {
    const latest = sales?.latest;
    if (!latest) return null;
    const ref = (sale: HomeMetricsSaleRef, withDepartment: boolean) =>
      `${sale.title} (${withDepartment ? `${departmentLabel(sale.department)}, ` : ""}${dayLabel(sale.endedAt)})`;
    const inDepartment = state.dept !== "all";
    const previous = sales?.previous;
    const against = previous
      ? inDepartment
        ? `the previous ${departmentLabel(state.dept)} sale, ${ref(previous, false)}`
        : `the previous sale, ${ref(previous, true)}`
      : "no earlier sale";
    return `Last closed sale, ${ref(latest, true)}, against ${against} · balances as of now`;
  }
  const days = periodDays(state.period);
  const grain = state.period === "90d" ? "week" : "day";
  return `Last ${days} days against the previous ${days} · balances as of now · one point a ${grain}`;
}

function contextFor(kpi: HomeKpiDto, state: HomeUrlState, generatedAt: string): string {
  switch (kpi.window) {
    case "tonight":
      return "Tonight";
    case "now":
      return `As of ${formatStaffTime(generatedAt)}`;
    case "last_30_days":
      return "Last 30 days";
    case "sale":
      return "Last closed sale";
    case "period":
      return state.period === "sale" ? "Last closed sale" : `Last ${periodDays(state.period)} days`;
  }
}

function seriesOf(kpi: HomeKpiDto): number[] {
  return kpi.series.points.flatMap((point) => (point.value === null ? [] : [point.value]));
}

/** The London day 30 calendar days before the figures were generated, as a day key. */
function thirtyDaysBefore(generatedAt: string): string {
  return addCalendarKeyDays(dayKey(new Date(generatedAt), LONDON_TIME_ZONE), -30);
}

function tileFor(
  entry: HomeKpiEntry,
  metric: MetricDefinition,
  kpi: HomeKpiDto | undefined,
  metrics: HomeMetricsDto,
  state: HomeUrlState,
  Link: LinkComponent,
  StateLink: LinkComponent,
  retryHref: string,
) {
  if (!kpi) {
    return (
      <StaffKpiTile
        key={entry.id}
        metric={metric}
        value={null}
        state="error"
        errorAction={<HomeRetry href={retryHref} StateLink={StateLink} />}
      />
    );
  }
  const change = metricChange(metric, kpi.value, kpi.comparison.value);
  const series = seriesOf(kpi);
  const trend = change !== null || series.length >= 2;
  const since =
    kpi.comparison.basis === "balance_30_days_ago"
      ? ` on ${tickLabel(thirtyDaysBefore(metrics.generatedAt))}`
      : "";
  return (
    <StaffKpiTile
      key={entry.id}
      metric={metric}
      value={kpi.value}
      change={change}
      series={series}
      {...(change ? { basis: `from ${plainValue(metric, kpi.comparison.value)}${since}` } : {})}
      context={trend ? contextFor(kpi, state, metrics.generatedAt) : "No trend yet"}
      href={homeKpiHref(entry.id)}
      Link={Link}
    />
  );
}

function BandFrame({
  block,
  state,
  StateLink,
  caption,
  children,
  busy,
}: {
  block: HomeBandProps["block"];
  state: HomeUrlState;
  StateLink: LinkComponent;
  caption: React.ReactNode;
  children: React.ReactNode;
  busy?: boolean | undefined;
}) {
  return (
    <section
      aria-labelledby={HEADING_ID}
      aria-busy={busy || undefined}
      data-home-block="kpiBand"
      className="flex flex-col gap-4"
    >
      <header className="flex min-w-0 flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1 max-sm:basis-full">
          <h2 id={HEADING_ID} className="font-staff text-staff-md font-semibold text-staff-fg">
            {block.label}
          </h2>
          <p className="m-0 min-h-4 text-staff-xs text-staff-muted">{caption}</p>
        </div>
        {block.periodSwitch ? <HomePeriodSwitch state={state} StateLink={StateLink} /> : null}
      </header>
      {children}
    </section>
  );
}

/**
 * The band for what the loader answered. `unavailable` keeps the band's height with a Try again
 * on every tile; `forbidden` draws nothing at all (a section someone can never use is absent).
 */
export function HomeKpiBandView({
  block,
  state,
  load,
  now = new Date(),
  Link = PlainLink,
  StateLink = PlainLink,
  freshness = {},
}: HomeBandProps & { load: HomeLoad<HomeMetricsDto> }) {
  if (load.status === "forbidden") return null;
  const entries = block.tiles;
  const registry = buildHomeMetrics(entries);
  const retryHref = buildHomeHref(state);

  if (load.status === "unavailable") {
    return (
      <BandFrame
        block={block}
        state={state}
        StateLink={StateLink}
        caption={bandCaption(state, block.periodSwitch, undefined)}
      >
        <div className={TILES}>
          {entries.map((entry) => (
            <StaffKpiTile
              key={entry.id}
              metric={registry[entry.id] as MetricDefinition}
              value={null}
              state="error"
              errorAction={<HomeRetry href={retryHref} StateLink={StateLink} />}
            />
          ))}
        </div>
      </BandFrame>
    );
  }

  const metrics = load.data;
  const byId = new Map(metrics.kpis.map((kpi) => [kpi.id, kpi]));
  const empty =
    entries.every((entry) => {
      const kpi = byId.get(entry.id);
      return !kpi || (kpi.value === null && seriesOf(kpi).length === 0);
    }) ||
    (state.period === "sale" && block.periodSwitch && !metrics.sales?.latest);
  const caption = empty
    ? "Figures appear after the first sale closes."
    : bandCaption(state, block.periodSwitch, metrics.sales, metrics.includesAtg);
  const updated = freshness.updated ?? staleSince(metrics.generatedAt, now);

  return (
    <BandFrame
      block={block}
      state={state}
      StateLink={StateLink}
      busy={freshness.busy}
      caption={
        <HomeFreshnessCaption
          caption={caption}
          updated={updated}
          refreshFailed={freshness.refreshFailed}
          retry={<HomeRetry href={retryHref} StateLink={StateLink} />}
        />
      }
    >
      <div className={`${TILES}${freshness.busy ? " opacity-60 transition-opacity" : ""}`}>
        {entries.map((entry) =>
          tileFor(
            entry,
            registry[entry.id] as MetricDefinition,
            byId.get(entry.id),
            metrics,
            state,
            Link,
            StateLink,
            retryHref,
          ),
        )}
      </div>
    </BandFrame>
  );
}

/** The band while it loads: the same header and the same tile frames, so nothing moves after. */
export function HomeKpiBandSkeleton({
  block,
  state,
  StateLink = PlainLink,
}: Pick<HomeBandProps, "block" | "state" | "StateLink">) {
  const registry = buildHomeMetrics(block.tiles);
  return (
    <BandFrame
      block={block}
      state={state}
      StateLink={StateLink}
      busy
      caption={
        state.period === "sale" && block.periodSwitch ? (
          <Skeleton className="h-3 w-64 max-w-full" />
        ) : (
          bandCaption(state, block.periodSwitch, undefined)
        )
      }
    >
      <div className={TILES}>
        {block.tiles.map((entry) => (
          <StaffKpiTile
            key={entry.id}
            metric={registry[entry.id] as MetricDefinition}
            value={null}
            state="loading"
          />
        ))}
      </div>
    </BandFrame>
  );
}

/** The server component: reads the band's source (shared with the charts) and draws it. */
export async function HomeKpiBand({
  block,
  state,
  now,
  Link,
  StateLink,
  freshness,
}: HomeBandProps & { block: HomeKpiBandBlock }) {
  const load = await block.load();
  return (
    <HomeKpiBandView
      block={block}
      state={state}
      load={load}
      {...(now ? { now } : {})}
      {...(Link ? { Link } : {})}
      {...(StateLink ? { StateLink } : {})}
      {...(freshness ? { freshness } : {})}
    />
  );
}
