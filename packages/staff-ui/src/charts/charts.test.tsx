import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BarList } from "./bar-list.js";
import { ChartCard } from "./chart-card.js";
import { ColumnChart, SaleColumns } from "./columns.js";
import { type MetricDefinition, metricChange } from "./metrics.js";
import { StaffKpiTile } from "./staff-kpi-tile.js";
import { StageBars } from "./stage-bars.js";
import { COUNT_FORMAT, MONEY_FORMAT, TrendChart } from "./trend-chart.js";

const hammer: MetricDefinition = {
  id: "hammer_total",
  label: "Hammer total",
  kind: "flow",
  unit: "pence",
  changeUnit: "percent",
  riseIsGood: true,
  capability: "finance.read",
};
const unpaid: MetricDefinition = {
  id: "unpaid_over_7_days",
  label: "Unpaid over 7 days",
  kind: "balance",
  unit: "pence",
  changeUnit: "pence",
  riseIsGood: false,
  capability: "finance.read",
};

const pounds = (value: number) => value * 100;

describe("StaffKpiTile", () => {
  it("shows the compact value, says the exact one, and the change in words", () => {
    render(
      <StaffKpiTile
        metric={hammer}
        value={pounds(412_380)}
        change={metricChange(hammer, pounds(412_380), pounds(340_000))}
        basis="vs previous 30 days"
        series={[1, 2, 3, 4].map(pounds)}
        context="Finance acts on this"
      />,
    );
    const tile = document.querySelector("[data-kpi-tile]") as HTMLElement;
    expect(within(tile).getByText("£412k")).toBeInTheDocument();
    expect(within(tile).getByText("£412,380")).toHaveClass("sr-only");
    expect(tile.querySelector("[data-kpi-change]")).toHaveAttribute("data-tone", "good");
    expect(within(tile).getByText(/Up 21%, better/)).toBeInTheDocument();
    expect(within(tile).getByText("Finance acts on this")).toBeInTheDocument();
  });

  it("is red when the move is bad whichever way it points, and green when it is good", () => {
    const { container, rerender } = render(
      <StaffKpiTile
        metric={unpaid}
        value={pounds(90_000)}
        change={metricChange(unpaid, pounds(90_000), pounds(60_000))}
      />,
    );
    const change = () => container.querySelector("[data-kpi-change]");
    expect(change()).toHaveAttribute("data-kpi-change", "up");
    expect(change()).toHaveAttribute("data-tone", "bad");
    expect(change()?.firstElementChild?.className).toContain("text-staff-danger-fg");
    rerender(
      <StaffKpiTile
        metric={unpaid}
        value={pounds(40_000)}
        change={metricChange(unpaid, pounds(40_000), pounds(60_000))}
      />,
    );
    expect(change()).toHaveAttribute("data-kpi-change", "down");
    expect(change()).toHaveAttribute("data-tone", "good");
    expect(change()?.firstElementChild?.className).toContain("text-staff-success-fg");
    expect(screen.getByText(/Down £20,000, better/)).toBeInTheDocument();
  });

  it("marks a balance as now and a flow not", () => {
    const { rerender } = render(<StaffKpiTile metric={unpaid} value={0} />);
    // Two chips: beside the label from sm up, and in the last row on a phone, where the label
    // keeps the whole row. Only one of them shows at a time.
    const chips = screen.getAllByText("now");
    expect(chips).toHaveLength(2);
    expect(chips.map((chip) => chip.className.includes("max-sm:hidden"))).toEqual([true, false]);
    expect(chips[1]?.className).toContain("sm:hidden");
    rerender(<StaffKpiTile metric={hammer} value={0} />);
    expect(screen.queryByText("now")).toBeNull();
  });

  it("links the whole tile to the list behind it", () => {
    render(<StaffKpiTile metric={hammer} value={pounds(5_000)} href="/lots?sold=1" />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/lots?sold=1");
    expect(link).toHaveTextContent("Hammer total: £5,000");
  });

  it("shows a dash, never 0, when the figure is missing or failed", () => {
    const { rerender } = render(
      <StaffKpiTile metric={hammer} value={null} context="Nothing yet" />,
    );
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByText("£0")).toBeNull();
    rerender(
      <StaffKpiTile
        metric={hammer}
        value={0}
        state="error"
        errorAction={<a href="#r">Try again</a>}
      />,
    );
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByText("Couldn't load")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText("£0")).toBeNull();
  });

  it("keeps the same 112px frame (104 on a phone) in every state", () => {
    const frames = [
      <StaffKpiTile key="a" metric={hammer} value={1} />,
      <StaffKpiTile key="b" metric={hammer} value={null} state="loading" />,
      <StaffKpiTile key="c" metric={hammer} value={null} state="error" />,
    ].map((tile) => render(tile).container.firstElementChild?.className ?? "");
    for (const className of frames) {
      expect(className).toContain("h-28");
      expect(className).toContain("max-sm:h-26");
    }
  });

  it("hides the loading tile from assistive technology", () => {
    render(<StaffKpiTile metric={hammer} value={null} state="loading" />);
    expect(document.querySelector("[data-kpi-tile=loading]")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("fills a running total from zero and draws a rate fitted with no fill", () => {
    const flow = render(<StaffKpiTile metric={hammer} value={4} series={[1, 2, 3, 4]} />).container;
    expect(flow.querySelectorAll("svg linearGradient").length).toBeGreaterThan(0);
    const rate: MetricDefinition = { ...hammer, unit: "rate", changeUnit: "points" };
    const fitted = render(
      <StaffKpiTile metric={rate} value={62} series={[58, 60, 62, 61]} />,
    ).container;
    expect(fitted.querySelectorAll("svg").length).toBe(2);
    expect(fitted.querySelector("svg linearGradient")).toBeNull();
    // Two sizes, one shown per breakpoint: 88 wide, 56 on a phone.
    expect([...fitted.querySelectorAll("svg")].map((svg) => svg.getAttribute("width"))).toEqual([
      "56",
      "88",
    ]);
  });

  it("never scales the sparkline: value first at its natural width, the spark wraps out of sight", () => {
    const rate: MetricDefinition = { ...hammer, unit: "rate", changeUnit: "points" };
    for (const metric of [hammer, rate]) {
      const { container, unmount } = render(
        <StaffKpiTile
          metric={metric}
          value={metric === hammer ? pounds(6_480_000_000_00) : 62}
          series={[1, 2, 3, 4]}
        />,
      );
      const value = container.querySelector("span.font-staff-display") as HTMLElement;
      // The row is one clipped line; the value never shrinks and truncates only past the tile.
      const row = value.parentElement as HTMLElement;
      expect(row.className).toContain("flex-wrap");
      expect(row.className).toContain("overflow-hidden");
      expect(row.className).toContain("h-8");
      expect(value.className).toContain("shrink-0");
      expect(value.className).toContain("max-w-full");
      expect(value.className).toContain("truncate");
      expect(row.firstElementChild).toBe(value);
      expect(value.getAttribute("title")).toBeTruthy();
      const svgs = [...container.querySelectorAll("svg")];
      expect(svgs.map((svg) => svg.getAttribute("width"))).toEqual(["56", "88"]);
      expect(
        svgs.map((svg) => svg.getAttribute("class")?.split(" ").includes("sm:hidden")),
      ).toEqual([true, false]);
      expect(
        svgs.map((svg) => svg.getAttribute("class")?.split(" ").includes("max-sm:hidden")),
      ).toEqual([false, true]);
      for (const svg of svgs) {
        const classes = (svg.getAttribute("class") ?? "").split(" ");
        expect(classes).toContain("shrink-0");
        expect(classes).not.toContain("min-w-0");
        expect(classes.some((name) => name.includes("@["))).toBe(false);
      }
      unmount();
    }
  });

  it("draws a steady series as a flat line across the middle, with no fill", () => {
    const rate: MetricDefinition = { ...hammer, unit: "rate", changeUnit: "points" };
    for (const [metric, series] of [
      [hammer, [7, 7, 7, 7]],
      [hammer, [0, 0, 0]],
      [rate, [62, 62, 62]],
    ] as const) {
      const { container, unmount } = render(
        <StaffKpiTile metric={metric} value={7} series={series} />,
      );
      expect(container.querySelector("svg linearGradient")).toBeNull();
      const path = container.querySelector("svg path[stroke]");
      const ys = [...(path?.getAttribute("d") ?? "").matchAll(/[ML][\d.]+ ([\d.]+)/g)].map(
        (m) => m[1],
      );
      expect(ys.length).toBe(series.length);
      expect(new Set(ys)).toEqual(new Set(["12"]));
      unmount();
    }
  });

  it("draws no line for fewer than two points", () => {
    const { container } = render(<StaffKpiTile metric={hammer} value={4} series={[4]} />);
    expect(container.querySelector("svg")).toBeNull();
  });
});

const POINTS = Array.from({ length: 12 }, (_, index) => ({
  heading: `Day ${index + 1} · Thu ${index + 1} Dec`,
  tick: `${index + 1} Dec`,
  value: pounds((index + 1) * 175_375),
  ghostValue: pounds((index + 1) * 144_850),
  ghostLabel: `Tue ${index + 1} Nov`,
}));

describe("TrendChart", () => {
  const trend = () =>
    render(
      <TrendChart
        points={POINTS}
        slots={30}
        ghost={Array.from({ length: 30 }, (_, index) => ({ value: pounds((index + 1) * 144_850) }))}
        name="Hammer, running total"
        ghostName="Previous 30 days"
        format={MONEY_FORMAT}
        summary="Hammer, running total: £2,104,500 after 12 days."
      />,
    ).container;

  it("draws the line and the ghost as SVG, the ghost dashed 4 3 at 1.5px", () => {
    const container = trend();
    const line = container.querySelector("[data-trend=line]");
    const ghost = container.querySelector("[data-trend=ghost]");
    expect(line).toHaveAttribute("stroke-width", "1.5");
    expect(ghost).toHaveAttribute("stroke-width", "1.5");
    expect(ghost).toHaveAttribute("stroke-dasharray", "4 3");
    expect(ghost).toHaveAttribute("stroke", "var(--color-staff-subtle)");
    expect(line).not.toHaveAttribute("stroke-dasharray");
    expect(container.querySelector("[data-trend=end]")).not.toBeNull();
  });

  it("stops the line at today while the ghost runs the whole period", () => {
    const container = trend();
    const lineEnd = Number(
      /L([\d.]+) /.exec(
        container.querySelector("[data-trend=line]")?.getAttribute("d") ?? "",
      )?.[1] ?? 0,
    );
    const lineLast = (container.querySelector("[data-trend=line]")?.getAttribute("d") ?? "")
      .split("L")
      .pop();
    const ghostLast = (container.querySelector("[data-trend=ghost]")?.getAttribute("d") ?? "")
      .split("L")
      .pop();
    expect(lineEnd).toBeGreaterThan(0);
    // 12 of 30 days: the last point sits at 11/29 of the width; the ghost reaches the right edge.
    expect(Number.parseFloat(lineLast ?? "0")).toBeCloseTo((11 / 29) * 100, 1);
    expect(Number.parseFloat(ghostLast ?? "0")).toBe(100);
  });

  it("has three gridlines labelled 0, the middle and the top in the muted 12px axis text", () => {
    const container = trend();
    const gutter = container.querySelector(".grid > div[aria-hidden]");
    const labels = [...(gutter?.querySelectorAll("span") ?? [])].map((span) => span.textContent);
    // The top is rounded up to a scale that halves cleanly, and fits the longer ghost.
    expect(labels).toEqual(["£5.00m", "£2.50m", "£0"]);
    for (const span of gutter?.querySelectorAll("span") ?? []) {
      expect(span.className).toContain("text-staff-xs");
      expect(span.className).toContain("text-staff-muted");
    }
    expect(container.querySelector(".grid")?.className).toContain("grid-cols-[44px_minmax(0,1fr)]");
  });

  it("labels the plot with a one-sentence summary and makes it one tab stop", () => {
    trend();
    const plot = screen.getByRole("group", {
      name: "Hammer, running total: £2,104,500 after 12 days.",
    });
    expect(plot).toHaveAttribute("tabindex", "0");
    expect(plot.querySelectorAll("[tabindex]")).toHaveLength(0);
  });

  it("carries one tooltip per point for the island, with the exact figures", () => {
    trend();
    const plot = document.querySelector("[data-chart-plot]") as HTMLElement;
    const tips = JSON.parse(plot.dataset.tips ?? "[]") as string[][];
    expect(tips).toHaveLength(12);
    const last = tips[11] ?? [];
    expect(last[0]).toBe("Day 12 · Thu 12 Dec");
    expect(last[1]).toContain("£2,104,500");
    expect(last[1]).toContain("▲ 21%");
    expect(last[2]).toBe("Tue 12 Nov £1,738,200");
    const xs = JSON.parse(plot.dataset.xs ?? "[]") as number[];
    expect(xs[0]).toBe(0);
    expect(xs[11]).toBeCloseTo(11 / 29, 3);
  });

  it("gives a table view with one row per point and the exact amounts", () => {
    trend();
    const table = screen.getByRole("table", { hidden: true });
    expect(table.closest("[data-chart-view=table]")).toHaveAttribute("hidden");
    const rows = within(table).getAllByRole("row", { hidden: true });
    expect(rows).toHaveLength(13);
    expect(rows[12]).toHaveTextContent("£2,104,500");
    expect(rows[12]).toHaveTextContent("Tue 12 Nov £1,738,200");
    expect(rows[12]).toHaveTextContent("Up 21%, better");
  });

  it("shows four x labels on a phone and up to six on a desktop", () => {
    const container = trend();
    const labels = [...container.querySelectorAll("div.relative.mt-2 > span")];
    const onPhone = labels.filter((label) => !label.className.split(" ").includes("max-sm:hidden"));
    const onDesktop = labels.filter((label) => !label.className.split(" ").includes("sm:hidden"));
    expect(onDesktop).toHaveLength(6);
    expect(onPhone).toHaveLength(4);
  });

  it("uses a whole-number scale for counts", () => {
    const { container } = render(
      <TrendChart
        points={[1, 2, 3].map((value, index) => ({
          heading: `Day ${index}`,
          tick: `${index}`,
          value,
        }))}
        name="Registrations"
        format={COUNT_FORMAT}
        summary="Registrations."
      />,
    );
    const labels = [
      ...(container.querySelector(".grid > div[aria-hidden]")?.querySelectorAll("span") ?? []),
    ].map((span) => span.textContent);
    expect(labels).toEqual(["4", "2", "0"]);
  });
});

describe("TrendChart tooltip change", () => {
  const points = [
    { heading: "Day 1", tick: "1", value: 20_000, ghostValue: 10_000 },
    { heading: "Day 2", tick: "2", value: 40_000, ghostValue: 20_000 },
  ];
  const tipsOf = (compare?: boolean) => {
    const { container } = render(
      <TrendChart
        points={points}
        name="Cash in"
        ghostName="Cash out"
        format={COUNT_FORMAT}
        summary="Cash in."
        {...(compare === undefined ? {} : { ghostCompare: compare })}
      />,
    );
    return container.querySelector("[data-tips]")?.getAttribute("data-tips") ?? "";
  };

  it("shows the change against the ghost by default", () => {
    expect(tipsOf()).toContain("▲");
  });

  it("drops the change row when the ghost is not a comparison", () => {
    const tips = tipsOf(false);
    expect(tips).not.toContain("▲");
    expect(tips).toContain("Cash out");
  });
});

describe("SaleColumns and ColumnChart", () => {
  const sales = Array.from({ length: 10 }, (_, index) => ({
    tick: `${index + 1} Nov`,
    heading: `${index + 1} Nov · Watches`,
    value: pounds((index + 1) * 40_000),
  }));

  it("shows the last eight sales, the latest in ink with the only value label", () => {
    const { container } = render(
      <SaleColumns sales={sales} name="Hammer" format={MONEY_FORMAT} summary="Hammer by sale." />,
    );
    const bars = container.querySelectorAll("[data-col]");
    expect(bars).toHaveLength(8);
    expect(bars[7]?.className).toContain("bg-staff-ink");
    for (const bar of [...bars].slice(0, 7)) {
      expect(bar.className).toContain("bg-staff-subtle");
      expect(bar.className).toContain("rounded-t-staff-xs");
      expect(bar.className).toContain("max-w-6");
    }
    expect(screen.getByText("£400k")).toBeInTheDocument();
    expect(
      container.querySelectorAll("[data-chart-plot] span.font-medium.whitespace-nowrap"),
    ).toHaveLength(1);
  });

  it("outlines what is booked, inks today and labels only the busiest column", () => {
    const { container } = render(
      <ColumnChart
        name="Parcels"
        format={COUNT_FORMAT}
        summary="Parcels by day."
        columns={[
          { tick: "1", heading: "Mon", value: 4 },
          { tick: "2", heading: "Tue", value: 11 },
          { tick: "3", heading: "Wed", value: 6, tone: "current" },
          { tick: "4", heading: "Thu", value: 9, tone: "booked", note: "Booked" },
        ]}
      />,
    );
    const bars = container.querySelectorAll("[data-col]");
    expect(bars[0]?.className).toContain("bg-staff-subtle");
    expect(bars[2]?.className).toContain("bg-staff-ink");
    expect(bars[3]?.className).toContain("border-staff-line-strong");
    expect(bars[3]?.className).toContain("bg-transparent");
    const labels = container.querySelectorAll(
      "[data-chart-plot] span.font-medium.whitespace-nowrap",
    );
    expect(labels).toHaveLength(1);
    expect(labels[0]).toHaveTextContent("11");
  });

  it("has a table view with one row per column", () => {
    render(
      <SaleColumns sales={sales} name="Hammer" format={MONEY_FORMAT} summary="Hammer by sale." />,
    );
    expect(
      within(screen.getByRole("table", { hidden: true })).getAllByRole("row", { hidden: true }),
    ).toHaveLength(9);
  });
});

describe("BarList", () => {
  const rows = [
    {
      id: "watches",
      name: "Watches",
      percent: 84,
      sold: 126,
      offered: 150,
      bidsPerLot: 6.4,
      change: metricChange({ changeUnit: "points", riseIsGood: true }, 8400, 7980),
      href: "/lots?department=watches",
    },
    {
      id: "books",
      name: "Books",
      percent: null,
      sold: 0,
      offered: 0,
      bidsPerLot: null,
      href: "/lots?department=books",
    },
  ];

  it("lists one link per department, in the order given, to the filtered list", () => {
    render(<BarList rows={rows} houseAverage={71} label="Sell-through by department" />);
    const list = screen.getByRole("list", { name: "Sell-through by department" });
    const links = within(list).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/lots?department=watches",
      "/lots?department=books",
    ]);
    expect(links[0]).toHaveTextContent("84%");
    expect(links[0]).toHaveTextContent("126 of 150");
    expect(links[0]).toHaveTextContent("6.4");
    expect(links[0]).toHaveTextContent("Up 4.2 pts, better");
    expect(links[0]?.className).toContain("min-h-11");
  });

  it("uses the specified grid and a house-average tick", () => {
    const { container } = render(<BarList rows={rows} houseAverage={71} label="By department" />);
    expect(container.querySelector("a")?.className).toContain(
      "grid-cols-[160px_minmax(0,1fr)_48px_112px_96px]",
    );
    expect(container.querySelector("a")?.className).toContain("gap-3");
    expect(container.querySelector("a")?.className).toContain("max-[640px]:grid-cols-");
    const tick = container.querySelector("[data-house-average]") as HTMLElement;
    expect(tick.style.left).toBe("71%");
    expect(tick.className).toContain("w-px");
    expect(container.querySelectorAll("[data-house-average]")).toHaveLength(1);
  });

  it("says 'No lots closed' in place of an empty bar, and nothing else", () => {
    render(<BarList rows={rows} label="By department" />);
    expect(screen.getByText("No lots closed")).toBeInTheDocument();
    expect(screen.getAllByRole("meter", { hidden: true })).toHaveLength(1);
    const books = screen.getAllByRole("link")[1] as HTMLElement;
    expect(books).toHaveTextContent(/^BooksNo lots closed$/);
  });

  it("lets a long name wrap on a phone, in one row with the percentage", () => {
    const { container } = render(
      <BarList
        rows={[{ ...(rows[0] as (typeof rows)[0]), name: "Design & decorative arts" }]}
        label="By department"
      />,
    );
    const name = screen.getByText("Design & decorative arts");
    expect(name.className).toContain("max-[640px]:whitespace-normal");
    const first = name.parentElement?.parentElement as HTMLElement;
    expect(first.className).toContain("max-[640px]:flex");
    expect(first.className).toContain("max-[640px]:col-span-2");
    expect(first).toHaveTextContent("84%");
    expect(container.querySelectorAll("a")).toHaveLength(1);
  });
});

describe("StageBars", () => {
  const groups = [
    {
      id: "buyers",
      title: "From buyers",
      rows: [
        { id: "invoiced", label: "Invoiced", value: pounds(2_410_000), segment: false, href: "/i" },
        { id: "paid", label: "Paid", value: pounds(2_409_000), href: "/p" },
        { id: "unpaid", label: "Unpaid", value: pounds(1_000), href: "/u" },
      ],
    },
    {
      id: "sellers",
      title: "To sellers",
      rows: [
        { id: "owed", label: "Owed", value: pounds(100_000), segment: false, href: "/o" },
        { id: "out", label: "Paid out", value: pounds(90_000), href: "/po" },
        {
          id: "due",
          label: "Due",
          value: pounds(10_000),
          href: "/d",
          tone: "warning" as const,
          warning: "2 payouts failed",
        },
      ],
    },
  ];

  it("gives a shortened warning its exact form in the title and for screen readers", () => {
    const [first, second] = groups as [(typeof groups)[0], (typeof groups)[1]];
    const sellers = {
      ...second,
      rows: second.rows.map((row) =>
        row.id === "due"
          ? {
              ...row,
              warning: "£34.8k in failed payouts",
              warningExact: "£34,800 in failed payouts",
            }
          : row,
      ),
    };
    render(<StageBars groups={[first, sellers]} />);
    const short = screen.getByText("£34.8k in failed payouts");
    expect(short).toHaveAttribute("aria-hidden", "true");
    expect(short.parentElement).toHaveAttribute("title", "£34,800 in failed payouts");
    expect(screen.getByText("£34,800 in failed payouts")).toHaveClass("sr-only");
  });

  it("draws one bar per group from the parts, with 2px gaps and a 6px minimum", () => {
    const { container } = render(<StageBars groups={groups} />);
    const tracks = container.querySelectorAll("[data-stage-track]");
    expect(tracks).toHaveLength(2);
    expect(tracks[0]?.className).toContain("gap-0.5");
    expect(tracks[0]?.className).toContain("bg-staff-neutral-bg");
    expect(tracks[0]?.className).toContain("shadow-[inset_0_0_0_1px_var(--color-staff-line)]");
    const segments = tracks[0]?.querySelectorAll("[data-stage-segment]") ?? [];
    expect([...segments].map((segment) => segment.getAttribute("data-stage-segment"))).toEqual([
      "paid",
      "unpaid",
    ]);
    for (const segment of segments) expect(segment.className).toContain("min-w-1.5");
  });

  it("uses amber only for a warning row, with an icon and the reason in words", () => {
    const { container } = render(<StageBars groups={groups} />);
    const amber = [...container.querySelectorAll("[class*='warning']")];
    expect(amber.length).toBeGreaterThan(0);
    expect(container.querySelector("[data-stage-segment=due]")?.className).toContain(
      "bg-staff-warning-dot",
    );
    expect(container.querySelector("[data-stage-segment=paid]")?.className).not.toContain(
      "warning",
    );
    expect(screen.getByText("2 payouts failed")).toBeInTheDocument();
    expect(container.querySelector("svg.lucide-triangle-alert")).not.toBeNull();
  });

  it("makes every stage a 44px link with the exact amount for screen readers", () => {
    render(<StageBars groups={groups} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(6);
    for (const link of links) expect(link.className).toContain("min-h-11");
    expect(links[0]).toHaveTextContent("£2.41m");
    expect(links[0]).toHaveTextContent("£2,410,000");
  });

  it("draws an empty group as a bare track", () => {
    const { container } = render(
      <StageBars
        groups={[
          {
            id: "g",
            title: "From buyers",
            rows: [{ id: "paid", label: "Paid", value: 0, href: "/p" }],
          },
        ]}
      />,
    );
    expect(container.querySelectorAll("[data-stage-segment]")).toHaveLength(0);
    expect(container.querySelector("[data-stage-track]")).not.toBeNull();
  });
});

describe("ChartCard", () => {
  const Body = () => <p>The chart</p>;
  const retry = <a href="#retry">Try again</a>;

  it("puts the title and legend in the header and the filters as links with aria-current", () => {
    render(
      <ChartCard
        title="Sales performance"
        caption="Last 30 days"
        legend={[
          { label: "Hammer, running total", mark: "line" },
          { label: "Previous 30 days", mark: "ghost" },
        ]}
        filters={[
          { label: "All", href: "?dept=all", current: true },
          { label: "Watches", href: "?dept=watches" },
        ]}
        filterLabel="Department"
      >
        <Body />
      </ChartCard>,
    );
    const region = screen.getByRole("region", { name: "Sales performance" });
    const header = region.querySelector("header") as HTMLElement;
    expect(within(header).getByText("Hammer, running total")).toBeInTheDocument();
    const nav = within(header).getByRole("navigation", { name: "Department" });
    expect(within(nav).getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "true");
    expect(within(nav).getByRole("link", { name: "Watches" })).not.toHaveAttribute("aria-current");
    expect(within(nav).getByRole("link", { name: "Watches" })).toHaveAttribute(
      "href",
      "?dept=watches",
    );
    expect(within(nav).getByRole("link", { name: "All" }).className).toContain("h-7");
    expect(within(nav).getByRole("link", { name: "All" }).className).toContain(
      "pointer-coarse:h-11",
    );
  });

  it("has a pressed table toggle", () => {
    render(
      <ChartCard title="Sales">
        <Body />
      </ChartCard>,
    );
    expect(screen.getByRole("button", { name: "Show as table" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("leaves the toggle off when asked", () => {
    render(
      <ChartCard title="Sales" tableToggle={false}>
        <Body />
      </ChartCard>,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows a skeleton of the final shape and is busy while loading", () => {
    const { container } = render(<ChartCard title="Sales" state="loading" />);
    expect(screen.getByRole("region", { name: "Sales" })).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector("[data-chart-skeleton=plot] .grid")?.className).toContain(
      "grid-cols-[44px_minmax(0,1fr)]",
    );
    expect(container.querySelectorAll("[data-chart-skeleton=plot] .border-t")).toHaveLength(3);
    // The header is the same as the loaded one; the toggle waits for the figures.
    expect(screen.getByRole("button", { name: "Show as table" })).toBeDisabled();
  });

  it("draws 40px skeleton rows for bars", () => {
    const { container } = render(
      <ChartCard title="Sales" state="loading" skeleton="bars" skeletonRows={3} />,
    );
    const rows = container.querySelectorAll("[data-chart-skeleton=bars] > .h-10");
    expect(rows).toHaveLength(3);
    expect(rows[0]?.className).toContain("h-10");
  });

  it("says 'No trend yet' when empty, at the plot's height", () => {
    render(<ChartCard title="Sales" state="empty" />);
    const empty = screen.getByText("No trend yet").closest("div") as HTMLElement;
    expect(screen.getByText("The chart starts after the first sale closes.")).toBeInTheDocument();
    expect(empty.className).toContain("min-h-66");
    expect(empty.className).toContain("max-sm:min-h-58");
  });

  it.each([
    ["plot", 5, "min-h-66 max-sm:min-h-58"],
    ["stages", 5, "min-h-90"],
    ["bars", 14, "--chart-rows"],
    ["rows", 3, "--chart-rows"],
  ] as const)("sizes the empty and error bodies to the %s skeleton", (skeleton, rows, expected) => {
    for (const state of ["empty", "error"] as const) {
      const { container, unmount } = render(
        <ChartCard title="Sales" state={state} skeleton={skeleton} skeletonRows={rows} />,
      );
      const body = container.querySelector(
        state === "empty" ? "div.bg-staff-sunken" : "[role=alert]",
      ) as HTMLElement;
      expect(body.className).toContain(expected);
      if (skeleton === "bars" || skeleton === "rows")
        expect(body.style.getPropertyValue("--chart-rows")).toBe(String(rows));
      unmount();
    }
  });

  it("makes the bars body as tall as its rows: 24px of header and 40px a row, 68px on a phone", () => {
    const { container } = render(
      <ChartCard title="Sales" state="error" skeleton="bars" skeletonRows={14} />,
    );
    const body = container.querySelector("[role=alert]") as HTMLElement;
    expect(body.className).toContain("min-h-[calc(1.5rem_+_var(--chart-rows)_*_2.5rem)]");
    expect(body.className).toContain("max-[640px]:min-h-[calc(var(--chart-rows)_*_4.25rem)]");
  });

  it("replaces the chart with a message and Try again when the first load fails", () => {
    render(
      <ChartCard title="Sales" state="error" retry={retry}>
        <Body />
      </ChartCard>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Sales couldn't load");
    expect(screen.getByRole("alert")).toHaveTextContent("The figures above are up to date.");
    expect(screen.getByRole("link", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText("The chart")).toBeNull();
  });

  it("adds 'updated 14:30' to the caption when the figures are old", () => {
    render(
      <ChartCard title="Sales" caption="Last 30 days" updated="14:30">
        <Body />
      </ChartCard>,
    );
    expect(screen.getByText(/Last 30 days · updated 14:30/)).toBeInTheDocument();
  });

  it("keeps the figures and says the refresh failed", () => {
    render(
      <ChartCard
        title="Sales"
        caption="Last 30 days"
        refreshFailed={{ shown: "14:25" }}
        retry={retry}
      >
        <Body />
      </ChartCard>,
    );
    expect(screen.getByText("The chart")).toBeInTheDocument();
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Couldn't refresh · showing 14:25 · Try again");
    expect(within(status).getByRole("link", { name: "Try again" })).toBeInTheDocument();
  });

  it("dims the old figures to 60% and marks the card busy while a period loads", () => {
    render(
      <ChartCard title="Sales" busy>
        <Body />
      </ChartCard>,
    );
    expect(screen.getByRole("region", { name: "Sales" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("The chart").parentElement?.className).toContain("opacity-60");
  });
});

describe("charts and axe", () => {
  it("has no axe violations in any state", { timeout: 20_000 }, async () => {
    const axe = (await import("axe-core")).default;
    const { container } = render(
      <div>
        <h2>Charts</h2>
        <StaffKpiTile metric={hammer} value={pounds(412_380)} series={[1, 2, 3]} href="/x" />
        <StaffKpiTile metric={hammer} value={null} state="error" />
        <ChartCard
          title="Trend"
          legend={[{ label: "Line", mark: "line" }]}
          filters={[{ label: "All", href: "#", current: true }]}
        >
          <TrendChart
            points={POINTS}
            slots={30}
            ghost={POINTS}
            name="Hammer"
            ghostName="Before"
            format={MONEY_FORMAT}
            summary="Hammer rose."
          />
        </ChartCard>
        <ChartCard title="Columns">
          <ColumnChart
            name="Parcels"
            format={COUNT_FORMAT}
            summary="Parcels."
            columns={[{ tick: "1", heading: "Mon", value: 3 }]}
          />
        </ChartCard>
        <ChartCard title="Departments" tableToggle={false}>
          <BarList
            label="By department"
            houseAverage={50}
            rows={[
              {
                id: "w",
                name: "Watches",
                percent: 80,
                sold: 8,
                offered: 10,
                bidsPerLot: 2,
                href: "#w",
              },
            ]}
          />
        </ChartCard>
        <ChartCard title="Pipeline" tableToggle={false}>
          <StageBars
            groups={[
              {
                id: "g",
                title: "From buyers",
                rows: [{ id: "p", label: "Paid", value: 100, href: "#p" }],
              },
            ]}
          />
        </ChartCard>
        <ChartCard title="Loading" state="loading" />
        <ChartCard title="Empty" state="empty" />
        <ChartCard title="Broken" state="error" retry={<a href="#r">Try again</a>} />
      </div>,
    );
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      // jsdom has no layout; contrast is checked in a real browser (see the kit sheet screenshots).
      rules: { "color-contrast": { enabled: false } },
    });
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
      ),
    ).toEqual([]);
  });
});

describe("the table view's caption", () => {
  it("is the card's title when one is given, and the series' name otherwise", () => {
    const points = [1, 2].map((n) => ({ heading: `Day ${n}`, tick: `${n}`, value: n * 100 }));
    const { container, rerender } = render(
      <TrendChart points={points} name="Cash in" format={COUNT_FORMAT} summary="Cash in." />,
    );
    expect(container.querySelector("caption")?.textContent).toBe("Cash in");
    rerender(
      <TrendChart
        points={points}
        name="Cash in"
        tableTitle="Cash in and out"
        format={COUNT_FORMAT}
        summary="Cash in."
      />,
    );
    expect(container.querySelector("caption")?.textContent).toBe("Cash in and out");
    expect(container.querySelector("[data-chart-view=table]")).toHaveAttribute(
      "aria-label",
      "Cash in and out, table",
    );
    // The series' name still heads its column.
    expect(container.querySelector("th:nth-child(2)")?.textContent).toBe("Cash in");
    rerender(
      <ColumnChart
        columns={[{ tick: "a", heading: "A", value: 3 }]}
        name="Bids"
        tableTitle="Where tonight's bidding is"
        format={COUNT_FORMAT}
        summary="Bids."
      />,
    );
    expect(container.querySelector("caption")?.textContent).toBe("Where tonight's bidding is");
  });
});
