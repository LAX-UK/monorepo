import type { HomeLoad } from "@/lib/admin/home/home-load";
import type { HomeChartsBlock } from "@/lib/admin/home/home-model";
import type { HomeChartEntry } from "@/lib/admin/home/home-registry";
import { buildHomeHref } from "@/lib/admin/home/home-url-state";
import type { HomeUrlState } from "@/lib/admin/home/home-url-state";
import { ChartCard, StaffChartIsland } from "@auction/staff-ui/charts";
import { PlainLink } from "@auction/ui/lax/link";
import type { LinkComponent } from "@auction/ui/lax/link";
import type { HomeMetricsDto } from "@auction/validators";
import { buildHomeChart, homeChartFrame, homeChartHead } from "./home-chart-cards";
import type { ChartBuildContext } from "./home-chart-shared";
import type { HomeFreshness } from "./home-freshness";
import { HomeFreshnessCaption } from "./home-freshness-caption";
import { HomeRetry } from "./home-retry";

/**
 * The charts row (H11 to H14): two or three charts per role from the series API, each in the
 * kit's ChartCard so every state has the chart's own size: loading skeleton, "No trend yet",
 * "couldn't load" with Try again, and with figures on screen the stale caption, a failed refresh
 * and the busy 60%. A chart the person may not see is not in the model, so it is not here: no
 * placeholder, no blur. Cards size to their content and never stretch to match a neighbour.
 */

export type HomeChartsRowProps = {
  block: Pick<HomeChartsBlock, "label" | "charts" | "periodSwitch">;
  state: HomeUrlState;
  /** Whether a KPI follows the department: the filter then sits on the first chart that has one. */
  departmentFilter: boolean;
  now?: Date;
  /** For rows that open another page: the departments and the money pipeline. */
  Link?: LinkComponent;
  /** For a change that stays on Home: the department filter and Try again. */
  StateLink?: LinkComponent;
  freshness?: HomeFreshness;
};

const HEADING_ID = "home-charts";

const FILTERABLE = ["salesPerformance", "salesColumns", "sellThroughBySale"] as const;

function contextFor(
  entry: HomeChartEntry,
  props: HomeChartsRowProps,
  filterOn: string | undefined,
  Link: LinkComponent,
): ChartBuildContext {
  return {
    state: props.state,
    departmentFilter: props.departmentFilter && entry.id === filterOn,
    tonightOnly: !props.block.periodSwitch,
    Link,
  };
}

/**
 * Where each chart sits: one column on a phone, two from lg. The department list needs the whole
 * width for its bars, so it closes the row; the others go two by two, and an odd one out (the
 * first, so the pairs stay together) takes the full width.
 */
export function layoutCharts(
  charts: readonly HomeChartEntry[],
): Array<{ entry: HomeChartEntry; wide: boolean }> {
  const wideOnes = charts.filter((chart) => chart.id === "sellThroughByDepartment");
  const rest = charts.filter((chart) => chart.id !== "sellThroughByDepartment");
  return [
    ...rest.map((entry, index) => ({ entry, wide: rest.length % 2 === 1 && index === 0 })),
    ...wideOnes.map((entry) => ({ entry, wide: true })),
  ];
}

const WIDE = "lg:col-span-2";

/** The grid of cards; cards size to their content and never stretch to match a neighbour. */
function ChartsGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid items-start gap-4 lg:grid-cols-2">{children}</div>;
}

function ChartsFrame({
  block,
  busy,
  children,
}: {
  block: HomeChartsRowProps["block"];
  busy?: boolean | undefined;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={HEADING_ID}
      aria-busy={busy || undefined}
      data-home-block="chartsRow"
      className="flex flex-col gap-4"
    >
      <h2 id={HEADING_ID} className="sr-only">
        {block.label}
      </h2>
      <ChartsGrid>{children}</ChartsGrid>
    </section>
  );
}

function filterOnFor(charts: readonly HomeChartEntry[]): string | undefined {
  return charts.find((chart) => (FILTERABLE as readonly string[]).includes(chart.id))?.id;
}

/**
 * The row for what the loader answered. A failed first load keeps every card at its size with
 * "couldn't load" and Try again; `forbidden` draws nothing (the section is absent, not empty).
 */
export function HomeChartsRowView({
  load,
  now = new Date(),
  Link = PlainLink,
  StateLink = PlainLink,
  freshness = {},
  ...props
}: HomeChartsRowProps & { load: HomeLoad<HomeMetricsDto> }) {
  if (load.status === "forbidden") return null;
  const { block, state } = props;
  const filterOn = filterOnFor(block.charts);
  const retry = <HomeRetry href={buildHomeHref(state)} StateLink={StateLink} />;
  const metrics = load.status === "ready" ? load.data : null;

  return (
    <ChartsFrame block={block} busy={freshness.busy}>
      {layoutCharts(block.charts).map(({ entry, wide }) => {
        const ctx = contextFor(
          entry,
          { block, state, departmentFilter: props.departmentFilter },
          filterOn,
          Link,
        );
        const frame = homeChartFrame(entry.id, ctx);
        const built = metrics ? buildHomeChart(entry.id, metrics, ctx, now) : null;
        if (!metrics || !built) {
          return (
            <ChartCard
              key={entry.id}
              {...homeChartHead(entry.id, ctx)}
              state="error"
              retry={retry}
              Link={StateLink}
              {...(wide ? { className: WIDE } : {})}
              {...frame}
            />
          );
        }
        return (
          <ChartCard
            key={entry.id}
            title={built.title}
            caption={
              <HomeFreshnessCaption
                caption={built.caption}
                generatedAt={metrics.generatedAt}
                now={now}
                updated={freshness.updated}
                refreshFailed={freshness.refreshFailed}
                retry={retry}
              />
            }
            {...(built.legend ? { legend: built.legend } : {})}
            {...(built.emptyText ? { emptyText: built.emptyText } : {})}
            {...(built.emptyDetail ? { emptyDetail: built.emptyDetail } : {})}
            state={built.empty ? "empty" : "ready"}
            {...(wide ? { className: WIDE } : {})}
            busy={freshness.busy ?? false}
            Link={StateLink}
            {...frame}
          >
            {built.body}
          </ChartCard>
        );
      })}
      {block.charts.length > 0 ? <StaffChartIsland /> : null}
    </ChartsFrame>
  );
}

/** The row while it loads: every card as a skeleton of the plot, bars or stages it becomes. */
export function HomeChartsRowSkeleton({
  Link = PlainLink,
  StateLink = PlainLink,
  ...props
}: Pick<HomeChartsRowProps, "block" | "state" | "departmentFilter" | "Link" | "StateLink">) {
  const filterOn = filterOnFor(props.block.charts);
  return (
    <ChartsFrame block={props.block} busy>
      {layoutCharts(props.block.charts).map(({ entry, wide }) => {
        const ctx = contextFor(entry, props, filterOn, Link);
        return (
          <ChartCard
            key={entry.id}
            {...homeChartHead(entry.id, ctx)}
            state="loading"
            {...(wide ? { className: WIDE } : {})}
            Link={StateLink}
            {...homeChartFrame(entry.id, ctx)}
          />
        );
      })}
    </ChartsFrame>
  );
}

/** The server component: reads the charts' source (shared with the band) and draws the row. */
export async function HomeChartsRow({
  block,
  now,
  Link,
  StateLink,
  freshness,
  ...props
}: HomeChartsRowProps & { block: HomeChartsBlock }) {
  const load = await block.load();
  return (
    <HomeChartsRowView
      block={block}
      load={load}
      {...props}
      {...(now ? { now } : {})}
      {...(Link ? { Link } : {})}
      {...(StateLink ? { StateLink } : {})}
      {...(freshness ? { freshness } : {})}
    />
  );
}
