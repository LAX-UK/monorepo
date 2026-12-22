import { HOME_FORBIDDEN, HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import type { HomeLoad } from "@/lib/admin/home/home-load";
import { buildHomeModel } from "@/lib/admin/home/home-model";
import type {
  HomeBlock,
  HomeChartsBlock,
  HomeKpiBandBlock,
  HomeLoaders,
  HomeModel,
} from "@/lib/admin/home/home-model";
import type { HomeUrlState } from "@/lib/admin/home/home-url-state";
import type { LinkComponent } from "@auction/ui/lax/link";
import { PlainLink } from "@auction/ui/lax/link";
import type { HomeMetricsDto } from "@auction/validators";
import type * as React from "react";
import { HomeChartsRowSkeleton, HomeChartsRowView } from "./home-charts-row";
import type { HomeFreshness } from "./home-freshness";
import { HOME_KIT_ROLES, type HomeKitRole } from "./home-kit-roles";
import { HomeKpiBandSkeleton, HomeKpiBandView } from "./home-kpi-band";
import {
  HOME_FIXTURE_NOW,
  HOME_FIXTURE_TONIGHT,
  homeEmptyMetricsFixture,
  homeMetricsFixture,
} from "./home-metrics-fixtures";

/**
 * The Home KPI band and charts row on the kit sheet: each role's set in every state, drawn from
 * fixtures through the same model and views the page uses. Reached at `/admin/kit/home` in dev
 * and test builds only (the file is `page.kit.tsx`); nothing here is a route in a deploy build.
 */

const NO_LOADERS: HomeLoaders = {
  metrics: async () => HOME_UNAVAILABLE,
  summary: async () => HOME_UNAVAILABLE,
  today: async () => HOME_UNAVAILABLE,
  sales: async () => homeReady({ rows: [], total: 0, live: 0, departments: [] }),
  liveCount: async () => homeReady(0),
};

const blockOf = <T extends HomeBlock>(model: HomeModel, id: T["id"]): T | undefined =>
  model.blocks.find((block): block is T => block.id === id);

type Shown = {
  band?: HomeKpiBandBlock | undefined;
  charts?: HomeChartsBlock | undefined;
};

function Pair({
  model,
  load,
  Link,
  StateLink,
  now,
  freshness,
}: {
  model: HomeModel;
  load: HomeLoad<HomeMetricsDto>;
  Link: LinkComponent;
  StateLink: LinkComponent;
  now: Date;
  freshness?: HomeFreshness;
}) {
  const shown: Shown = {
    band: blockOf<HomeKpiBandBlock>(model, "kpiBand"),
    charts: blockOf<HomeChartsBlock>(model, "chartsRow"),
  };
  const common = { state: model.state, now, Link, StateLink, ...(freshness ? { freshness } : {}) };
  return (
    <div className="flex flex-col gap-6">
      {shown.band ? <HomeKpiBandView block={shown.band} load={load} {...common} /> : null}
      {shown.charts ? (
        <HomeChartsRowView
          block={shown.charts}
          load={load}
          departmentFilter={model.departmentFilter}
          {...common}
        />
      ) : null}
    </div>
  );
}

function State({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div
      data-kit-state={id}
      className="flex min-w-0 flex-col gap-3 border-b border-staff-line-subtle py-6 last:border-b-0"
    >
      <p className="m-0 text-staff-xs font-medium text-staff-muted">{label}</p>
      {children}
    </div>
  );
}

function RoleStates({
  role,
  Link,
  StateLink,
}: { role: HomeKitRole; Link: LinkComponent; StateLink: LinkComponent }) {
  const links = { Link, StateLink };
  const now = role.tonight ? HOME_FIXTURE_TONIGHT : HOME_FIXTURE_NOW;
  const model = (state: HomeUrlState) =>
    buildHomeModel({ staffRoles: [...role.roles] }, state, NO_LOADERS);
  const at = (period: HomeUrlState["period"], dept = "all"): HomeUrlState => ({
    period,
    dept,
    salesDept: "all",
  });
  const ready = (state: HomeUrlState) => homeReady(homeMetricsFixture(state, { now }));
  const base = model(at("30d"));
  const periods = base.periodSwitch;
  const prefix = role.id;
  const stale = new Date(now.getTime() + 4 * 60_000);

  return (
    <section
      aria-labelledby={`home-kit-${prefix}`}
      data-kit-role={prefix}
      className="flex flex-col"
    >
      <header className="flex flex-col gap-1 pb-2">
        <h2
          id={`home-kit-${prefix}`}
          className="m-0 font-staff-display text-staff-lg font-semibold"
        >
          {role.title}
        </h2>
        <p className="m-0 max-w-[72ch] text-staff-sm text-staff-muted">{role.description}</p>
      </header>
      <State id={`${prefix}/ready`} label={periods ? "Ready, last 30 days" : "Ready, tonight"}>
        <Pair model={base} load={ready(at("30d"))} {...links} now={now} />
      </State>
      {periods ? (
        <>
          <State id={`${prefix}/7d`} label="Last 7 days">
            <Pair model={model(at("7d"))} load={ready(at("7d"))} {...links} now={now} />
          </State>
          <State id={`${prefix}/90d`} label="Last 90 days, one point a week">
            <Pair model={model(at("90d"))} load={ready(at("90d"))} {...links} now={now} />
          </State>
          <State id={`${prefix}/sale`} label="By sale">
            <Pair model={model(at("sale"))} load={ready(at("sale"))} {...links} now={now} />
          </State>
          {role.id === "administrator" ? (
            <State id={`${prefix}/department`} label="One department chosen">
              <Pair
                model={model(at("30d", "watches-clocks"))}
                load={ready(at("30d", "watches-clocks"))}
                {...links}
                now={now}
              />
            </State>
          ) : null}
        </>
      ) : null}
      <State id={`${prefix}/loading`} label="Loading: skeletons at the final sizes">
        <div className="flex flex-col gap-6">
          {blockOf<HomeKpiBandBlock>(base, "kpiBand") ? (
            <HomeKpiBandSkeleton
              block={blockOf<HomeKpiBandBlock>(base, "kpiBand") as HomeKpiBandBlock}
              state={base.state}
              {...links}
            />
          ) : null}
          {blockOf<HomeChartsBlock>(base, "chartsRow") ? (
            <HomeChartsRowSkeleton
              block={blockOf<HomeChartsBlock>(base, "chartsRow") as HomeChartsBlock}
              state={base.state}
              departmentFilter={base.departmentFilter}
              {...links}
            />
          ) : null}
        </div>
      </State>
      <State id={`${prefix}/empty`} label="Empty: before the first sale closes">
        <Pair
          model={base}
          load={homeReady(homeEmptyMetricsFixture(base.state, now))}
          {...links}
          now={now}
        />
      </State>
      <State
        id={`${prefix}/failed`}
        label="First load failed: each block says so and offers Try again"
      >
        <Pair model={base} load={HOME_UNAVAILABLE} {...links} now={now} />
      </State>
      <State
        id={`${prefix}/forbidden`}
        label="Refused by the API: the blocks are absent, not empty"
      >
        <Pair model={base} load={HOME_FORBIDDEN} {...links} now={now} />
        <p className="m-0 text-staff-sm text-staff-muted">Nothing is drawn here.</p>
      </State>
      <State id={`${prefix}/stale`} label="Stale: the figures are more than a minute old">
        <Pair
          model={base}
          load={homeReady(
            homeMetricsFixture(base.state, {
              now,
              generatedAt: new Date(now.getTime() - 4 * 60_000),
            }),
          )}
          {...links}
          now={stale}
        />
      </State>
      <State id={`${prefix}/refresh-failed`} label="A refresh failed: the figures stay">
        <Pair
          model={base}
          load={ready(base.state)}
          {...links}
          now={now}
          freshness={{ refreshFailed: { shown: "14:25" } }}
        />
      </State>
      <State id={`${prefix}/busy`} label="A new period is loading: the old figures at 60%">
        <Pair
          model={base}
          load={ready(base.state)}
          {...links}
          now={now}
          freshness={{ busy: true }}
        />
      </State>
    </section>
  );
}

/** Every role's Home band and charts, in every state. */
export function HomeChartsKitSheet({
  Link = PlainLink,
  StateLink = PlainLink,
  roles = HOME_KIT_ROLES,
}: {
  /** For rows that open another page. */
  Link?: LinkComponent;
  /** For a change that stays on Home: period, department and Try again. */
  StateLink?: LinkComponent;
  roles?: readonly HomeKitRole[];
}) {
  return (
    <div data-kit-sheet="charts" className="flex flex-col gap-6">
      {roles.map((role) => (
        <RoleStates key={role.id} role={role} Link={Link} StateLink={StateLink} />
      ))}
    </div>
  );
}
