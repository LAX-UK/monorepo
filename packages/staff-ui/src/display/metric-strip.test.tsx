import { PlainLink, Sparkline, metricChange, sparklinePoints } from "@auction/ui/lax";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AttentionStrip } from "./attention-strip.js";
import { MetricStrip } from "./metric-strip.js";
import { StatGrid } from "./stat-grid.js";

describe("MetricStrip", () => {
  it("shows a hint under a value, and nothing where a metric has none", () => {
    render(
      <MetricStrip
        label="Sales summary"
        period="Now"
        items={[
          { id: "live", label: "Live", value: "5", hint: "4 on ATG" },
          { id: "upcoming", label: "Upcoming", value: "1" },
        ]}
      />,
    );
    expect(screen.getByText("4 on ATG")).toBeInTheDocument();
    expect(screen.getAllByText(/on ATG/)).toHaveLength(1);
  });

  it("shows at most four metrics in one surface, with the period stated", () => {
    render(
      <MetricStrip
        label="Payments summary"
        period="Matching the current filters"
        Link={PlainLink}
        items={[
          { id: "a", label: "Volume", value: "£12,400.00", href: "/payments" },
          { id: "b", label: "Awaiting capture", value: "£0.00" },
          {
            id: "c",
            label: "Settled",
            value: "£9,100.00",
            comparison: {
              text: "12%",
              direction: "up",
              tone: "positive",
              basis: "vs previous 30 days",
            },
          },
          { id: "d", label: "Refunded", value: "£300.00" },
          { id: "e", label: "Fifth", value: "never shown" },
        ]}
      />,
    );
    const strip = screen.getByRole("region", { name: "Payments summary" });
    expect(within(strip).getByText("Matching the current filters")).toBeInTheDocument();
    expect(within(strip).getAllByRole("term")).toHaveLength(4);
    expect(within(strip).queryByText("never shown")).not.toBeInTheDocument();
    // The whole cell is the link, named by its label and value.
    expect(within(strip).getByRole("link", { name: "Volume: £12,400.00" })).toHaveAttribute(
      "href",
      "/payments",
    );
    // The arrow is spoken as a word with what it compares, so the change never relies on colour.
    expect(within(strip).getByText("Up 12% vs previous 30 days")).toHaveClass("sr-only");
  });

  it("draws the trend only where there is one, in ink whatever the tone", () => {
    const { container } = render(
      <MetricStrip
        label="Lots summary"
        period="All lots"
        items={[
          { id: "a", label: "Ending", value: "7", tone: "attention", trend: [1, 3, 2, 5] },
          { id: "b", label: "Drafts", value: "18" },
          { id: "c", label: "Hammer", value: null, trend: [1, 2, 3] },
        ]}
      />,
    );
    const cells = container.querySelectorAll("[data-metric-cell]");
    expect(cells[0]?.querySelectorAll("svg.text-lax-fg").length).toBeGreaterThan(0);
    expect(cells[1]?.querySelector("svg")).toBeNull();
    // A missing number shows a dash and no chart.
    expect(cells[2]).toHaveTextContent("—No data");
    expect(cells[2]?.querySelector("svg")).toBeNull();
  });

  it("passes figureSize to its cells, so the Overview strip can use the 24px step", () => {
    const items = [{ id: "a", label: "Lots", value: "7" }];
    const { container, rerender } = render(
      <MetricStrip label="Lots summary" period="All lots" items={items} figureSize="display" />,
    );
    expect(container.querySelector("dd span.font-semibold")?.className).toContain(
      "@min-[12rem]:text-lax-24",
    );
    rerender(<MetricStrip label="Lots summary" period="All lots" items={items} />);
    expect(container.querySelector("dd span.font-semibold")?.className).not.toMatch(
      /(^| )@min-\[12rem\]:text-lax-24/,
    );
  });

  it("holds the display size in the loading placeholders", () => {
    const { container } = render(
      <MetricStrip label="Summary" period="Last 7 days" items={[]} loading figureSize="display" />,
    );
    expect(container.querySelector("[data-metric-cell] .mb-2")).not.toBeNull();
  });

  it("holds the strip's shape with placeholders while loading", () => {
    render(
      <MetricStrip label="Summary" period="Last 7 days" items={[]} loading placeholders={3} />,
    );
    const strip = screen.getByRole("region", { name: "Summary" });
    expect(strip).toHaveAttribute("aria-busy", "true");
    expect(within(strip).queryAllByRole("term")).toHaveLength(0);
    expect(strip.querySelectorAll("[data-metric-cell]")).toHaveLength(3);
  });

  it("renders nothing without metrics", () => {
    const { container } = render(<MetricStrip label="Summary" period="Today" items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("StatGrid", () => {
  it("uses the metric cell, with the record's context line under the value", () => {
    render(
      <StatGrid
        label="Sale numbers"
        period="Daily activity over the last 30 days"
        items={[
          { id: "lots", label: "Lots", value: "48", hint: "44 published", trend: [1, 2] },
          { id: "revenue", label: "Expected revenue", value: null },
        ]}
      />,
    );
    const grid = screen.getByRole("region", { name: "Sale numbers" });
    expect(within(grid).getByText("Daily activity over the last 30 days")).toBeInTheDocument();
    expect(within(grid).getByText("44 published")).toBeInTheDocument();
    expect(within(grid).getByText("No data")).toHaveClass("sr-only");
  });
});

describe("Sparkline", () => {
  it("scales the series into the box with zero on the baseline", () => {
    const points = sparklinePoints([0, 5, 10], 80, 24);
    expect(points).toEqual([
      [3, 21],
      [40, 12],
      [77, 3],
    ]);
  });

  it("measures from zero, so a steady series sits at the top and no activity on the floor", () => {
    expect(sparklinePoints([4, 4], 80, 24).map(([, y]) => y)).toEqual([3, 3]);
    expect(sparklinePoints([0, 0], 80, 24).map(([, y]) => y)).toEqual([21, 21]);
  });

  it("draws nothing for fewer than two points", () => {
    const { container } = render(<Sparkline values={[3]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("draws the line, area and end dot from the ink colour", () => {
    const { container } = render(<Sparkline values={[1, 3, 2, 5]} />);
    const svg = container.querySelector("svg");
    const line = svg?.querySelector("path[stroke]");
    expect(svg?.getAttribute("class")).toContain("text-lax-fg");
    expect(line?.getAttribute("stroke")).toBe("currentColor");
    expect(line?.getAttribute("stroke-width")).toBe("1.5");
    expect(svg?.querySelector("circle")?.getAttribute("fill")).toBe("currentColor");
    expect(svg?.querySelector("stop")?.getAttribute("stop-color")).toBe("currentColor");
  });
});

describe("metricChange", () => {
  it("states the change as a percentage, toned by whether a rise is good", () => {
    expect(metricChange({ current: 112, prior: 100, basis: "vs last week", rise: "good" })).toEqual(
      { text: "12%", direction: "up", tone: "positive", basis: "vs last week" },
    );
    expect(metricChange({ current: 112, prior: 100, basis: "vs last week", rise: "bad" })).toEqual({
      text: "12%",
      direction: "up",
      tone: "negative",
      basis: "vs last week",
    });
    expect(metricChange({ current: 80, prior: 100, basis: "vs last week" })).toMatchObject({
      text: "20%",
      direction: "down",
      tone: "neutral",
    });
    expect(metricChange({ current: 100.2, prior: 100, basis: "b", rise: "good" })).toMatchObject({
      text: "0%",
      direction: "flat",
      tone: "neutral",
    });
  });

  it("has no change to show when there is nothing before", () => {
    expect(metricChange({ current: 5, prior: 0, basis: "b" })).toBeUndefined();
  });
});

describe("AttentionStrip", () => {
  it("lists one line per waiting issue, linking to the filtered view, with no dismiss", () => {
    render(
      <AttentionStrip
        Link={PlainLink}
        items={[
          {
            id: "review",
            count: 10,
            label: "payments need manual review",
            href: "/payments?manualReview=1",
            tone: "warning",
          },
          { id: "none", count: 0, label: "disputes open", href: "/disputes" },
        ]}
      />,
    );
    const strip = screen.getByRole("region", { name: "Needs attention" });
    const links = within(strip).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent("10 payments need manual reviewReview");
    expect(links[0]).toHaveAttribute("href", "/payments?manualReview=1");
    expect(within(strip).queryByRole("button")).not.toBeInTheDocument();
  });

  it("puts the action on its own line under the sentence below sm, beside it from sm up", () => {
    render(
      <AttentionStrip
        Link={PlainLink}
        items={[
          {
            id: "a",
            count: 1,
            label: "sale has finished bidding on ATG",
            href: "/a",
            actionLabel: "Close on ATG",
          },
        ]}
      />,
    );
    const link = screen.getByRole("link");
    expect(link).toHaveClass("grid", "sm:flex");
    const action = screen.getByText("Close on ATG");
    expect(action).toHaveClass("col-start-2", "sm:col-auto");
  });

  it("says an issue could not be read as a quiet line, not a link, instead of showing nothing", () => {
    render(
      <AttentionStrip
        Link={PlainLink}
        items={[
          {
            id: "atg",
            count: 0,
            label: "Couldn't load ATG items",
            href: "",
            unavailable: true,
          },
        ]}
      />,
    );
    const strip = screen.getByRole("region", { name: "Needs attention" });
    expect(within(strip).getByText("Couldn't load ATG items")).toBeInTheDocument();
    expect(within(strip).queryByRole("link")).not.toBeInTheDocument();
  });

  it("renders nothing when every issue is clear", () => {
    const { container } = render(
      <AttentionStrip Link={PlainLink} items={[{ id: "a", count: 0, label: "x", href: "/" }]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("lays out as many cells per row as asked, so a short set leaves no empty cell", () => {
    const { container } = render(
      <StatGrid
        label="Three facts"
        columns={3}
        narrowColumns={1}
        items={[
          { id: "a", label: "A", value: "1" },
          { id: "b", label: "B", value: "2" },
          { id: "c", label: "C", value: "3" },
        ]}
      />,
    );
    const grid = container.querySelector(".grid");
    expect(grid?.className).toContain("md:grid-cols-3");
    expect(grid?.className).toContain("grid-cols-1");
    expect(grid?.className).not.toContain("md:grid-cols-4");
  });
  it("sizes to its item count when columns is not given, up to four", () => {
    const items = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `s${i}`, label: `S${i}`, value: `${i}` }));
    const cls = (n: number) =>
      render(<StatGrid label={`n${n}`} items={items(n)} />).container.querySelector(".grid")
        ?.className ?? "";
    expect(cls(2)).toContain("md:grid-cols-2");
    expect(cls(3)).toContain("md:grid-cols-3");
    expect(cls(3)).not.toContain("md:grid-cols-4");
    expect(cls(4)).toContain("md:grid-cols-4");
    expect(cls(6)).toContain("md:grid-cols-4");
  });
});
