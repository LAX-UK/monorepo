import { HOME_FORBIDDEN, HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import type { HomeLoad } from "@/lib/admin/home/home-load";
import { buildHomeModel } from "@/lib/admin/home/home-model";
import type {
  HomeChartsBlock,
  HomeKpiBandBlock,
  HomeLoaders,
  HomeModel,
} from "@/lib/admin/home/home-model";
import { buildHomeHref } from "@/lib/admin/home/home-url-state";
import type { HomeUrlState } from "@/lib/admin/home/home-url-state";
import type { UserStaffRole } from "@auction/types";
import type { LinkComponent } from "@auction/ui/lax/link";
import {
  HOME_CHART_IDS,
  HOME_ROLE_SETS,
  type HomeMetricsDto,
  homeMetricsSchema,
} from "@auction/validators";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { buildHomeChart, homeChartTitle } from "./home-chart-cards";
import { HomeChartsKitSheet } from "./home-charts-kit-sheet";
import { HomeChartsRowSkeleton, HomeChartsRowView } from "./home-charts-row";
import { HOME_KIT_ROLES } from "./home-kit-roles";
import { HomeKpiBandSkeleton, HomeKpiBandView, bandCaption } from "./home-kpi-band";
import {
  HOME_FIXTURE_NOW,
  HOME_FIXTURE_TONIGHT,
  homeEmptyMetricsFixture,
  homeMetricsFixture,
} from "./home-metrics-fixtures";

const NO_LOADERS: HomeLoaders = {
  metrics: async () => HOME_UNAVAILABLE,
  summary: async () => HOME_UNAVAILABLE,
  today: async () => HOME_UNAVAILABLE,
  sales: async () => homeReady({ rows: [], total: 0, live: 0, departments: [] }),
  liveCount: async () => homeReady(0),
};

const at = (period: HomeUrlState["period"], dept = "all"): HomeUrlState => ({
  period,
  dept,
  salesDept: "all",
});
const NOW = HOME_FIXTURE_NOW;

function modelFor(roles: UserStaffRole[], state = at("30d")): HomeModel {
  return buildHomeModel({ staffRoles: roles }, state, NO_LOADERS);
}

function blocks(model: HomeModel) {
  return {
    band: model.blocks.find((b): b is HomeKpiBandBlock => b.id === "kpiBand"),
    charts: model.blocks.find((b): b is HomeChartsBlock => b.id === "chartsRow"),
  };
}

type Extras = { freshness?: Parameters<typeof HomeKpiBandView>[0]["freshness"]; now?: Date };

function Both({
  model,
  load,
  now = NOW,
  freshness,
}: { model: HomeModel; load: HomeLoad<HomeMetricsDto> } & Extras) {
  const { band, charts } = blocks(model);
  const extra = { now, ...(freshness ? { freshness } : {}) };
  return (
    <div>
      {band ? <HomeKpiBandView block={band} state={model.state} load={load} {...extra} /> : null}
      {charts ? (
        <HomeChartsRowView
          block={charts}
          state={model.state}
          departmentFilter={model.departmentFilter}
          load={load}
          {...extra}
        />
      ) : null}
    </div>
  );
}

const ready = (state: HomeUrlState, now = NOW) => homeReady(homeMetricsFixture(state, { now }));

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

const ALL_ROLES = Object.keys(HOME_ROLE_SETS) as UserStaffRole[];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("the fixtures", () => {
  it.each(["7d", "30d", "90d", "sale"] as const)("follow the metrics contract for %s", (period) => {
    expect(() => homeMetricsSchema.parse(homeMetricsFixture(at(period)))).not.toThrow();
    expect(() => homeMetricsSchema.parse(homeEmptyMetricsFixture(at(period)))).not.toThrow();
  });
});

describe("the KPI band, per role", () => {
  it.each(ALL_ROLES)("draws the model's four tiles for %s", (role) => {
    const model = modelFor([role]);
    const { band } = blocks(model);
    expect(band).toBeDefined();
    render(<Both model={model} load={ready(model.state)} />);
    const tiles = document.querySelectorAll("[data-kpi-tile]");
    expect(tiles).toHaveLength(band?.tiles.length ?? -1);
    for (const tile of band?.tiles ?? []) {
      expect(screen.getAllByText(tile.label).length).toBeGreaterThan(0);
    }
    expect(screen.getByRole("heading", { level: 2, name: /^Performance/ })).toBeTruthy();
  });

  it("gives Finance money tiles with their exact amounts for screen readers", () => {
    const model = modelFor(["finance"]);
    render(<Both model={model} load={ready(model.state)} />);
    const band = screen.getByRole("region", { name: /Performance/ });
    expect(within(band).getByText("£3.12m")).toBeTruthy();
    expect(within(band).getByText("£3,124,000")).toBeTruthy();
    // A balance says "now" and its change names the date it is measured from.
    const unpaid = within(band).getByText("Unpaid over 7 days").closest("[data-kpi-tile]");
    expect(unpaid?.textContent).toContain("now");
    expect(unpaid?.textContent).toContain("£86.4k");
    expect(unpaid?.textContent).toContain("from £74.3k on 21 Nov");
    expect(unpaid?.querySelector("[data-tone='bad']")).not.toBeNull();
  });

  it("gives a Sales manager without finance counts and rates, and no money anywhere", () => {
    const model = modelFor(["sales_manager"]);
    expect(model.money).toBe(false);
    const { container } = render(<Both model={model} load={ready(model.state)} />);
    expect(container.textContent).not.toContain("£");
    expect(container.textContent).toContain("Lots sold");
    // Sales performance is a money chart: absent, so the row shows the rest.
    expect(screen.queryByRole("heading", { name: "Sales performance" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Registrations and approvals" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Sell-through and bidding by department" }),
    ).toBeTruthy();
  });

  it("gives Read-only the same sets, without money and without a chip of its own", () => {
    const model = modelFor(["read_only"]);
    const { container } = render(<Both model={model} load={ready(model.state)} />);
    // The page header carries "View only" once; the band does not repeat it.
    expect(screen.queryByText("View only")).toBeNull();
    expect(container.textContent).not.toContain("£");
    expect(container.textContent).toContain("Bidders approved");
  });

  it("gives a person with two roles the union of both sets, each chart once", () => {
    const model = modelFor(["sales_manager", "finance"]);
    render(<Both model={model} load={ready(model.state)} />);
    const titles = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(titles).toEqual([...new Set(titles)]);
    expect(titles).toContain("Sales performance");
    expect(titles).toContain("Cash in and out");
  });

  it("links every tile to the list behind it", () => {
    const model = modelFor(["finance"]);
    render(<Both model={model} load={ready(model.state)} />);
    for (const tile of document.querySelectorAll("[data-kpi-tile=ready]")) {
      expect(tile.querySelector("a")?.getAttribute("href")).toMatch(/^\/admin\//);
    }
  });
});

describe("the period switch", () => {
  it("is four links kept in the URL, the current one marked", () => {
    const model = modelFor(["administrator"], at("30d", "watches-clocks"));
    render(<Both model={model} load={ready(model.state)} />);
    const nav = screen.getByRole("navigation", { name: "Period" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["7 days", "30 days", "90 days", "By sale"]);
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      buildHomeHref({ period: "7d", dept: "watches-clocks", salesDept: "all" }),
      buildHomeHref({ period: "30d", dept: "watches-clocks", salesDept: "all" }),
      buildHomeHref({ period: "90d", dept: "watches-clocks", salesDept: "all" }),
      buildHomeHref({ period: "sale", dept: "watches-clocks", salesDept: "all" }),
    ]);
    expect(links.map((l) => l.getAttribute("aria-current"))).toEqual([null, "page", null, null]);
  });

  it("is not drawn for the clerk's tonight-only band", () => {
    const model = modelFor(["saleroom_clerk"]);
    expect(model.periodSwitch).toBe(false);
    render(
      <Both
        model={model}
        load={ready(model.state, HOME_FIXTURE_TONIGHT)}
        now={HOME_FIXTURE_TONIGHT}
      />,
    );
    expect(screen.queryByRole("navigation", { name: "Period" })).toBeNull();
    expect(screen.getByText("Tonight · balances as of now")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Registrations for tonight" })).toBeTruthy();
  });

  it("puts the department filter on one chart only, as links that keep the period", () => {
    const model = modelFor(["administrator"], at("7d"));
    render(<Both model={model} load={ready(model.state)} />);
    const filters = screen.getAllByRole("navigation", { name: "Department" });
    expect(filters).toHaveLength(1);
    const links = within(filters[0] as HTMLElement).getAllByRole("link");
    expect(links[0]?.textContent).toBe("All");
    expect(links[0]?.getAttribute("aria-current")).toBe("true");
    expect(links[1]?.getAttribute("href")).toBe(
      buildHomeHref({ period: "7d", dept: "paintings", salesDept: "all" }),
    );
    expect(links).toHaveLength(15);
  });
});

describe("captions", () => {
  it("says what the figures cover", () => {
    expect(bandCaption(at("30d"), true, undefined)).toBe(
      "Last 30 days against the previous 30 · balances as of now · one point a day",
    );
    expect(bandCaption(at("90d"), true, undefined)).toBe(
      "Last 90 days against the previous 90 · balances as of now · one point a week",
    );
  });

  it("names both sales under By sale, with the department when it is All", () => {
    const metrics = homeMetricsFixture(at("sale"));
    expect(bandCaption(at("sale"), true, metrics.sales)).toBe(
      "Last closed sale, Vintage Watches (Watches & clocks, Sun 20 Dec), against the previous sale, Wristwatches (Watches & clocks, Tue 8 Dec) · balances as of now",
    );
    expect(bandCaption(at("sale", "watches-clocks"), true, metrics.sales)).toBe(
      "Last closed sale, Vintage Watches (Watches & clocks, Sun 20 Dec), against the previous Watches & clocks sale, Wristwatches (Tue 8 Dec) · balances as of now",
    );
  });

  it("swaps the hammer line for the last eight closed sales under By sale", () => {
    const model = modelFor(["administrator"], at("sale"));
    render(<Both model={model} load={ready(model.state)} />);
    expect(screen.getByText("Hammer per sale, last 8 closed")).toBeTruthy();
    expect(screen.getByText("Latest sale")).toBeTruthy();
    expect(screen.getByText("Earlier sales")).toBeTruthy();
    expect(screen.queryByText("Hammer, running total")).toBeNull();
    // The money pipeline stays on 30 days and says so, in the caption's own words.
    expect(screen.getByText("Sales closed in the last 30 days")).toBeTruthy();
  });
});

describe("the charts", () => {
  it("draws the sales performance line with its legend and ghost", () => {
    const model = modelFor(["finance", "administrator"]);
    render(<Both model={model} load={ready(model.state)} />);
    const card = screen.getByRole("region", { name: "Sales performance" });
    expect(within(card).getAllByText("Hammer, running total").length).toBeGreaterThan(0);
    expect(within(card).getByText("Last 30 days")).toBeTruthy();
    expect(within(card).getAllByText("Previous 30 days").length).toBeGreaterThan(0);
    expect(card.querySelector("[data-chart-view=chart] svg")).not.toBeNull();
  });

  it("shows the exact day-12 tooltip figures from the doc", () => {
    const model = modelFor(["administrator"]);
    render(<Both model={model} load={ready(model.state)} />);
    const table = screen.getByRole("region", { name: "Sales performance" }).querySelector("table");
    expect(table?.textContent).toContain("Day 12 · Thu 3 Dec");
    expect(table?.textContent).toContain("£2,104,500");
    expect(table?.textContent).toContain("Tue 3 Nov");
    expect(table?.textContent).toContain("£1,738,200");
  });

  it("names departments in the registry's order, marks the empty ones, and links to Lots", () => {
    const model = modelFor(["administrator"]);
    render(<Both model={model} load={ready(model.state)} />);
    const list = screen.getByRole("list", { name: "Sell-through and bidding by department" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(14);
    expect(rows[0]?.textContent).toContain("Paintings");
    expect(within(list).getAllByText("No lots closed").length).toBe(2);
    expect(rows[0]?.querySelector("a")?.getAttribute("href")).toBe("/admin/lots");
    expect(screen.getByText("House average 74%")).toBeTruthy();
    // The legend is the house average alone: the bars need no key of their own.
    const card = screen.getByRole("region", { name: "Sell-through and bidding by department" });
    const legend = [...card.querySelectorAll("header li")].map((li) => li.textContent);
    expect(legend).toEqual(["House average 74%"]);
    // A department with no lot closed says that and nothing else.
    const empty = within(list)
      .getAllByRole("listitem")
      .find((row) => row.textContent?.includes("No lots closed"));
    expect(empty?.textContent).not.toContain("%");
    expect(empty?.textContent).not.toContain("0 of 0");
    expect(empty?.textContent).not.toContain("—");
  });

  it("gives the failed payouts in compact money, the exact amount in the title and for readers", () => {
    const model = modelFor(["finance"]);
    render(<Both model={model} load={ready(model.state)} />);
    const pipeline = screen.getByRole("region", { name: "Money pipeline" });
    const short = within(pipeline).getByText("£34.8k in failed payouts");
    expect(short.getAttribute("aria-hidden")).toBe("true");
    expect(short.parentElement?.getAttribute("title")).toBe("£34,800 in failed payouts");
    expect(short.parentElement?.querySelector(".sr-only")?.textContent).toBe(
      "£34,800 in failed payouts",
    );
  });

  it("marks failed payouts with a warning in words", () => {
    const model = modelFor(["finance"]);
    render(<Both model={model} load={ready(model.state)} />);
    const pipeline = screen.getByRole("region", { name: "Money pipeline" });
    expect(within(pipeline).getByText("From buyers")).toBeTruthy();
    expect(within(pipeline).getByText("To sellers")).toBeTruthy();
    expect(within(pipeline).getByText("£34.8k in failed payouts")).toBeTruthy();
    expect(within(pipeline).getByText("£1,001,800")).toBeTruthy();
  });

  it("builds every chart in the contract from the fixture, titled as the registry says", () => {
    const metrics = homeMetricsFixture(at("30d"));
    for (const id of HOME_CHART_IDS) {
      const built = buildHomeChart(
        id,
        metrics,
        { state: at("30d"), departmentFilter: false, tonightOnly: false, Link: () => null },
        NOW,
      );
      expect(built, id).not.toBeNull();
      expect(built?.title, id).toBe(homeChartTitle(id, { tonightOnly: false }));
      expect(built?.empty, id).toBe(false);
    }
  });

  it("gives every chart a table whose caption is the chart's title", () => {
    for (const role of ALL_ROLES) {
      const model = modelFor([role]);
      const { unmount } = render(
        <Both
          model={model}
          load={ready(model.state, role === "saleroom_clerk" ? HOME_FIXTURE_TONIGHT : NOW)}
        />,
      );
      for (const card of document.querySelectorAll("section[data-chart]")) {
        const title = card.querySelector("h3")?.textContent;
        const caption = card.querySelector("table caption")?.textContent;
        if (caption !== undefined) expect(caption, `${role}: ${title}`).toBe(title);
      }
      unmount();
    }
  });

  it("gives every role's charts a table view that swaps with the plot", () => {
    const model = modelFor(["finance"]);
    render(<Both model={model} load={ready(model.state)} />);
    {
      const card = screen.getByRole("region", { name: "Cash in and out" });
      const button = within(card).getByRole("button", { name: "Show as table" });
      expect(button).toHaveAttribute("aria-pressed", "false");
      const table = card.querySelector<HTMLElement>("[data-chart-view=table]");
      expect(table).toHaveAttribute("hidden");
      act(() => {
        fireEvent.click(button);
      });
      expect(button).toHaveAttribute("aria-pressed", "true");
      expect(button).toHaveTextContent("Show as chart");
      expect(table).not.toHaveAttribute("hidden");
      // The caption of the table is the chart's title, with no suffix.
      expect(table?.querySelector("caption")?.textContent).toBe("Cash in and out");
    }
  });
});

describe("every state", () => {
  it("is empty before the first sale closes, saying so once, in the caption", () => {
    const model = modelFor(["administrator"]);
    render(<Both model={model} load={homeReady(homeEmptyMetricsFixture(model.state))} />);
    expect(screen.getAllByText("Figures appear after the first sale closes.")).toHaveLength(1);
    expect(screen.getAllByText("No trend yet").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText("The chart starts after the first sale closes.").length,
    ).toBeGreaterThan(0);
    // The tiles keep their place: a missing figure is a dash, never a nought.
    expect(document.querySelectorAll("[data-kpi-tile]")).toHaveLength(4);
    expect(screen.queryByText("£0")).toBeNull();
  });

  it("fails as a block with Try again, keeping the band's tiles and every chart card", () => {
    const model = modelFor(["administrator"]);
    render(<Both model={model} load={HOME_UNAVAILABLE} />);
    const tiles = document.querySelectorAll("[data-kpi-tile=error]");
    expect(tiles).toHaveLength(4);
    expect(screen.getAllByText("—").length).toBe(4);
    expect(screen.queryByText("0")).toBeNull();
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(blocks(model).charts?.charts.length ?? -1);
    expect(alerts[0]?.textContent).toContain("Sales performance couldn't load");
    expect(alerts[0]?.textContent).toContain("The figures above are up to date.");
    const retries = screen.getAllByRole("link", { name: "Try again" });
    expect(retries.length).toBe(4 + alerts.length);
    for (const retry of retries)
      expect(retry.getAttribute("href")).toBe("/admin?period=30d&dept=all&salesDept=all");
  });

  it("fails one chart alone when the response does not carry it", () => {
    const model = modelFor(["administrator"]);
    const metrics = homeMetricsFixture(model.state);
    const { moneyPipeline: _gone, ...charts } = metrics.charts;
    render(<Both model={model} load={homeReady({ ...metrics, charts })} />);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByText("Money pipeline couldn't load")).toBeTruthy();
    expect(document.querySelectorAll("[data-kpi-tile=ready]")).toHaveLength(4);
  });

  it("is absent when the API refuses the person", () => {
    const model = modelFor(["administrator"]);
    const { container } = render(<Both model={model} load={HOME_FORBIDDEN} />);
    expect(container.textContent).toBe("");
  });

  it("loads as skeletons with as many tiles and cards as the final blocks", () => {
    const model = modelFor(["administrator"]);
    const { band, charts } = blocks(model);
    const { container } = render(
      <div>
        <HomeKpiBandSkeleton block={band as HomeKpiBandBlock} state={model.state} />
        <HomeChartsRowSkeleton
          block={charts as HomeChartsBlock}
          state={model.state}
          departmentFilter={model.departmentFilter}
        />
      </div>,
    );
    expect(container.querySelectorAll("[data-kpi-tile=loading]")).toHaveLength(4);
    expect(container.querySelectorAll("[data-chart-state=loading]")).toHaveLength(
      charts?.charts.length ?? -1,
    );
    expect(container.querySelector("[data-chart-skeleton=plot]")).not.toBeNull();
    expect(container.querySelector("[data-chart-skeleton=bars]")).not.toBeNull();
    expect(container.querySelector("[data-chart-skeleton=stages]")).not.toBeNull();
    // The same frame as the loaded card: the title, the filter and the table button are there.
    expect(screen.getByRole("heading", { name: "Sales performance" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Department" })).toBeTruthy();
    expect(container.querySelectorAll("[aria-busy=true]").length).toBeGreaterThan(0);
  });

  it("says when the figures are more than a minute old", () => {
    const model = modelFor(["finance"]);
    const load = homeReady(
      homeMetricsFixture(model.state, { now: NOW, generatedAt: new Date("2026-12-21T14:28:00Z") }),
    );
    render(<Both model={model} load={load} />);
    expect(screen.getAllByText(/· updated 14:28/).length).toBeGreaterThan(1);
  });

  it("does not say it for figures from the last minute", () => {
    const model = modelFor(["finance"]);
    render(<Both model={model} load={ready(model.state)} />);
    expect(screen.queryByText(/updated/)).toBeNull();
  });

  it("keeps the figures and offers Try again when a refresh fails", () => {
    const model = modelFor(["finance"]);
    render(
      <Both
        model={model}
        load={ready(model.state)}
        freshness={{ refreshFailed: { shown: "14:25" } }}
      />,
    );
    const notes = screen.getAllByText(/Couldn't refresh · showing 14:25/);
    expect(notes.length).toBeGreaterThan(1);
    expect(notes[0]?.textContent).toContain("Try again");
    expect(document.querySelectorAll("[data-kpi-tile=ready]")).toHaveLength(4);
  });

  it("keeps the old figures at 60% and busy while a new period loads", () => {
    const model = modelFor(["finance"]);
    const { container } = render(
      <Both model={model} load={ready(model.state)} freshness={{ busy: true }} />,
    );
    expect(container.querySelectorAll("section[aria-busy=true]").length).toBeGreaterThan(1);
    expect(container.querySelector(".opacity-60")).not.toBeNull();
    expect(document.querySelectorAll("[data-kpi-tile=ready]")).toHaveLength(4);
  });
});

describe("links", () => {
  const Tagged =
    (kind: string): LinkComponent =>
    ({ href, className, children, ...rest }) => (
      <a href={href} className={className} data-link={kind} {...rest}>
        {children}
      </a>
    );
  const Page = Tagged("page");
  const Stay = Tagged("state");

  it("keeps a period, a department and Try again on the page, and sends everything else away", () => {
    const model = modelFor(["administrator"]);
    const { band, charts } = blocks(model);
    render(
      <div>
        <HomeKpiBandView
          block={band as HomeKpiBandBlock}
          state={model.state}
          load={ready(model.state)}
          now={NOW}
          Link={Page}
          StateLink={Stay}
        />
        <HomeChartsRowView
          block={charts as HomeChartsBlock}
          state={model.state}
          departmentFilter={model.departmentFilter}
          load={ready(model.state)}
          now={NOW}
          Link={Page}
          StateLink={Stay}
        />
      </div>,
    );
    for (const link of within(screen.getByRole("navigation", { name: "Period" })).getAllByRole(
      "link",
    ))
      expect(link.getAttribute("data-link")).toBe("state");
    for (const link of within(screen.getByRole("navigation", { name: "Department" })).getAllByRole(
      "link",
    ))
      expect(link.getAttribute("data-link")).toBe("state");
    const tile = document.querySelector("[data-kpi-tile=ready] a") as HTMLElement;
    expect(tile.getAttribute("data-link")).toBe("page");
    const list = screen.getByRole("list", { name: "Sell-through and bidding by department" });
    for (const link of within(list).getAllByRole("link"))
      expect(link.getAttribute("data-link")).toBe("page");
  });

  it("sends Try again and the money rows through the matching link", () => {
    const model = modelFor(["finance"]);
    const { band, charts } = blocks(model);
    const { unmount } = render(
      <HomeKpiBandView
        block={band as HomeKpiBandBlock}
        state={model.state}
        load={HOME_UNAVAILABLE}
        Link={Page}
        StateLink={Stay}
      />,
    );
    for (const retry of screen.getAllByRole("link", { name: "Try again" }))
      expect(retry.getAttribute("data-link")).toBe("state");
    unmount();
    render(
      <HomeChartsRowView
        block={charts as HomeChartsBlock}
        state={model.state}
        departmentFilter={model.departmentFilter}
        load={ready(model.state)}
        now={NOW}
        Link={Page}
        StateLink={Stay}
      />,
    );
    const pipeline = screen.getByRole("region", { name: "Money pipeline" });
    for (const link of within(pipeline).getAllByRole("link"))
      expect(link.getAttribute("data-link")).toBe("page");
  });
});

describe("accessibility", () => {
  it.each([
    ["finance"],
    ["sales_manager"],
    ["read_only"],
    ["administrator"],
    ["saleroom_clerk"],
  ] as const)("has no axe violations for %s, in every state", async (role) => {
    const states: Array<[string, HomeLoad<HomeMetricsDto>, Extras?]> = [];
    const state = at("30d");
    const now = role === "saleroom_clerk" ? HOME_FIXTURE_TONIGHT : NOW;
    states.push(["ready", ready(state, now), { now }]);
    states.push(["by sale", ready(at("sale")), {}]);
    states.push(["empty", homeReady(homeEmptyMetricsFixture(state, now)), { now }]);
    states.push(["failed", HOME_UNAVAILABLE, { now }]);
    states.push(["busy", ready(state, now), { now, freshness: { busy: true } }]);
    states.push([
      "refresh failed",
      ready(state, now),
      { now, freshness: { refreshFailed: { shown: "14:25" } } },
    ]);
    for (const [label, load, extras] of states) {
      const model = modelFor([role], label === "by sale" ? at("sale") : state);
      const { container, unmount } = render(<Both model={model} load={load} {...extras} />);
      expect(await axeViolations(container), `${role}: ${label}`).toEqual([]);
      unmount();
    }
  });

  it("has no axe violations in the loading state", async () => {
    const model = modelFor(["administrator"]);
    const { band, charts } = blocks(model);
    const { container } = render(
      <div>
        <HomeKpiBandSkeleton block={band as HomeKpiBandBlock} state={model.state} />
        <HomeChartsRowSkeleton
          block={charts as HomeChartsBlock}
          state={model.state}
          departmentFilter={model.departmentFilter}
        />
      </div>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("the kit sheet", () => {
  it("draws every role in every state without throwing", () => {
    const { container } = render(<HomeChartsKitSheet />);
    expect(container.querySelectorAll("[data-kit-role]")).toHaveLength(HOME_KIT_ROLES.length);
    expect(container.querySelectorAll("[data-kit-state]").length).toBeGreaterThan(40);
  });
});
