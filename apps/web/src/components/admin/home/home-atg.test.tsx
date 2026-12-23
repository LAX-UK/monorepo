import { HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import type { HomeLoad } from "@/lib/admin/home/home-load";
import { buildHomeModel } from "@/lib/admin/home/home-model";
import type { HomeChartsBlock, HomeKpiBandBlock, HomeLoaders } from "@/lib/admin/home/home-model";
import type { HomeUrlState } from "@/lib/admin/home/home-url-state";
import type { HomeMetricsDto, HomeMetricsSaleRef } from "@auction/validators";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ATG_INCLUDED_NOTE, saleHeading, withAtgNote } from "./home-chart-shared";
import { HomeChartsRowSkeleton, HomeChartsRowView } from "./home-charts-row";
import { HomeKpiBandView } from "./home-kpi-band";
import {
  HOME_FIXTURE_NOW,
  homeEmptyMetricsFixture,
  homeMetricsFixture,
} from "./home-metrics-fixtures";
import { ATG_PIPELINE_NOTE } from "./home-sales-charts";

const NO_LOADERS: HomeLoaders = {
  metrics: async () => HOME_UNAVAILABLE,
  summary: async () => HOME_UNAVAILABLE,
  today: async () => HOME_UNAVAILABLE,
  sales: async () => homeReady({ rows: [], total: 0, live: 0, departments: [] }),
  liveCount: async () => homeReady(0),
};

const at = (period: HomeUrlState["period"]): HomeUrlState => ({
  period,
  dept: "all",
  salesDept: "all",
});

const SALE: HomeMetricsSaleRef = {
  id: "s1",
  title: "Summer watches",
  department: "watches-clocks",
  endedAt: "2026-12-14T17:00:00Z",
};

function View({ state, load }: { state: HomeUrlState; load: HomeLoad<HomeMetricsDto> }) {
  const model = buildHomeModel({ staffRoles: ["administrator"] }, state, NO_LOADERS);
  const band = model.blocks.find((b): b is HomeKpiBandBlock => b.id === "kpiBand");
  const charts = model.blocks.find((b): b is HomeChartsBlock => b.id === "chartsRow");
  return (
    <div>
      {band ? (
        <HomeKpiBandView block={band} state={model.state} load={load} now={HOME_FIXTURE_NOW} />
      ) : null}
      {charts ? (
        <HomeChartsRowView
          block={charts}
          state={model.state}
          departmentFilter={model.departmentFilter}
          load={load}
          now={HOME_FIXTURE_NOW}
        />
      ) : null}
    </div>
  );
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("ATG copy", () => {
  it("adds the quiet note only when the figure counts ATG results", () => {
    expect(ATG_INCLUDED_NOTE).toBe("Includes ATG sales");
    expect(withAtgNote("Hammer, running total", true)).toBe(
      "Hammer, running total · Includes ATG sales",
    );
    expect(withAtgNote("Hammer, running total", false)).toBe("Hammer, running total");
    expect(withAtgNote("Hammer, running total", undefined)).toBe("Hammer, running total");
  });

  it("names the pipeline's reason in one short sentence", () => {
    expect(ATG_PIPELINE_NOTE).toBe(
      "ATG sales are invoiced outside LAX, so they are not in the pipeline.",
    );
  });

  it("marks an ATG sale in the sale heading with the selling-platform label", () => {
    expect(saleHeading(SALE)).toBe("Summer watches · Watches & clocks · Mon 14 Dec");
    expect(saleHeading({ ...SALE, platform: "lax" })).toBe(saleHeading(SALE));
    expect(saleHeading({ ...SALE, platform: "atg" })).toBe(
      "Summer watches · Watches & clocks · Mon 14 Dec · On ATG",
    );
  });
});

describe("Home with ATG results", () => {
  it("ATG-only: captions the band and the charts that count ATG results", () => {
    const state = at("30d");
    const metrics = { ...homeMetricsFixture(state), includesAtg: true };
    render(<View state={state} load={homeReady(metrics)} />);
    // Only the tiles that count ATG results say so; the band caption and the other tiles do not.
    const noted = [...document.querySelectorAll("[data-kpi-tile]")].filter((tile) =>
      /Includes ATG sales/.test(tile.textContent ?? ""),
    );
    expect(
      noted.map((tile) => /Hammer total|Sell-through/.exec(tile.textContent ?? "")?.[0]),
    ).toEqual(["Hammer total", "Sell-through"]);
    expect(screen.queryByText(/balances as of now · Includes ATG sales/)).toBeNull();
    expect(screen.getAllByText(/Includes ATG sales/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText("Hammer, running total · Includes ATG sales")).toBeInTheDocument();
    expect(screen.getByText("Closed lots in the period · Includes ATG sales")).toBeInTheDocument();
    // The money pipeline is LAX invoices: its caption says nothing about ATG.
    expect(screen.getByText("Sales closed in the period")).toBeInTheDocument();
  });

  it("LAX only: no ATG note anywhere", () => {
    const state = at("30d");
    render(<View state={state} load={homeReady(homeMetricsFixture(state))} />);
    expect(screen.queryByText(/ATG/)).toBeNull();
  });

  it("By sale: marks an ATG sale and notes it under the sales chart", () => {
    const state = at("sale");
    const base = homeMetricsFixture(state);
    const sales = base.charts.salesColumns?.sales ?? [];
    const metrics: HomeMetricsDto = {
      ...base,
      includesAtg: true,
      charts: {
        ...base.charts,
        salesColumns: {
          sales: sales.map((entry, i) =>
            i === sales.length - 1 ? { ...entry, sale: { ...entry.sale, platform: "atg" } } : entry,
          ),
        },
      },
    };
    render(<View state={state} load={homeReady(metrics)} />);
    expect(
      screen.getByText("Hammer per sale, last 8 closed · Includes ATG sales"),
    ).toBeInTheDocument();
    expect(document.body.textContent).toContain("On ATG");
  });

  it("pipeline with only ATG sales closed: explains why, not 'starts after the first sale closes'", () => {
    const state = at("30d");
    const empty = homeEmptyMetricsFixture(state);
    const metrics: HomeMetricsDto = {
      ...empty,
      includesAtg: true,
      charts: {
        ...empty.charts,
        moneyPipeline: {
          windowDays: 30,
          atgOnly: true,
          fromBuyers: { invoicedPence: 0, paidPence: 0, unpaidPence: 0 },
          toSellers: { owedPence: 0, paidOutPence: 0, duePence: 0, failedPence: 0 },
        },
      },
    };
    render(<View state={state} load={homeReady(metrics)} />);
    const card = screen.getByRole("region", { name: "Money pipeline" });
    expect(card).toHaveTextContent("No LAX invoices in this period");
    expect(card).toHaveTextContent(ATG_PIPELINE_NOTE);
    expect(card).not.toHaveTextContent("The chart starts after the first sale closes.");
    // The other empty cards keep the default line.
    expect(
      screen.getAllByText("The chart starts after the first sale closes.").length,
    ).toBeGreaterThan(0);
  });

  it("pipeline with nothing closed keeps the default empty copy", () => {
    const state = at("30d");
    render(<View state={state} load={homeReady(homeEmptyMetricsFixture(state))} />);
    expect(screen.getByRole("region", { name: "Money pipeline" })).toHaveTextContent(
      "The chart starts after the first sale closes.",
    );
  });

  it("keeps its loading and error states free of ATG copy", () => {
    const state = at("30d");
    const model = buildHomeModel({ staffRoles: ["administrator"] }, state, NO_LOADERS);
    const charts = model.blocks.find(
      (b): b is HomeChartsBlock => b.id === "chartsRow",
    ) as HomeChartsBlock;
    const { unmount } = render(
      <HomeChartsRowSkeleton
        block={charts}
        state={model.state}
        departmentFilter={model.departmentFilter}
      />,
    );
    expect(document.querySelectorAll("[data-chart-state=loading]").length).toBeGreaterThan(0);
    expect(screen.queryByText(/ATG/)).toBeNull();
    unmount();
    render(<View state={state} load={HOME_UNAVAILABLE} />);
    expect(document.querySelectorAll("[data-chart-state=error]").length).toBeGreaterThan(0);
    expect(screen.queryByText(/ATG/)).toBeNull();
  });
});
