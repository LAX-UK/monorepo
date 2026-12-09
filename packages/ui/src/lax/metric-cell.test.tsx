import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MetricCell, isLongMetricValue } from "./index.js";

const trend = [1, 2, 3, 4];

describe("MetricCell with a long value", () => {
  it("recognises values that would crowd a trend beside them", () => {
    expect(isLongMetricValue("£5,638,464,102.00")).toBe(true);
    expect(isLongMetricValue("£1,250.00")).toBe(false);
    expect(isLongMetricValue(null)).toBe(false);
  });

  it("keeps the whole figure and puts the trend under it", () => {
    const { container } = render(
      <MetricCell
        item={{ id: "hammer", label: "Total hammer value", value: "£5,638,464,102.00", trend }}
      />,
    );
    expect(container.textContent).toContain("£5,638,464,102.00");
    // Only the compact trend is drawn: the wide one would sit beside the value.
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector("dl")?.className).not.toContain(
      "grid-cols-[minmax(0,1fr)_auto]",
    );
  });

  it("keeps a short value and its trend side by side", () => {
    const { container } = render(
      <MetricCell item={{ id: "lots", label: "Lots", value: "128", trend }} />,
    );
    expect(container.querySelectorAll("svg")).toHaveLength(2);
    expect(container.querySelector("dl")?.className).toContain("grid-cols-[minmax(0,1fr)_auto]");
  });
});

describe("MetricCell figure", () => {
  const figure = (container: HTMLElement) =>
    container.querySelector("dd span.font-semibold") as HTMLElement;

  it("sets the value in Montserrat semibold with tabular lining figures", () => {
    const { container } = render(
      <MetricCell item={{ id: "lots", label: "Lots", value: "£261,900.00" }} />,
    );
    const className = figure(container).className;
    for (const token of [
      "font-lax-display",
      "font-semibold",
      "tabular-nums",
      "lining-nums",
      "tracking-[-0.01em]",
    ]) {
      expect(className).toContain(token);
    }
  });

  it("keeps 20px for staff cells and steps down in a narrow cell", () => {
    const { container } = render(<MetricCell item={{ id: "lots", label: "Lots", value: "12" }} />);
    const className = figure(container).className;
    expect(className).toContain("text-lax-16");
    expect(className).toContain("@min-[10rem]:text-lax-20");
    expect(className).not.toMatch(/(^| )@min-\[12rem\]:text-lax-24/);
  });

  it("offers a 24px display step that steps down, so a long figure fits at 375px", () => {
    const { container } = render(
      <MetricCell size="display" item={{ id: "hammer", label: "Hammer", value: "£261,900.00" }} />,
    );
    const className = figure(container).className;
    expect(className).toContain("@min-[12rem]:text-lax-24");
    expect(className).toContain("@min-[10rem]:text-lax-20");
    expect(className).toContain("text-lax-16");
  });

  it("keeps the empty-value sentence in the interface face", () => {
    const { getByText } = render(
      <MetricCell
        item={{ id: "sold", label: "Sold", value: null, emptyText: "Nothing sold yet" }}
      />,
    );
    expect(getByText("Nothing sold yet").className).toContain("font-lax");
  });
});

describe("MetricCell sparkline", () => {
  it.each(["neutral", "positive", "attention", "critical"] as const)(
    "draws the %s trend in ink, leaving tone to the chip, icon and bar",
    (tone) => {
      const { container } = render(
        <MetricCell
          item={{
            id: tone,
            label: tone,
            value: "5",
            tone,
            trend,
            comparison: { text: "4%", direction: "up", tone: "positive" },
          }}
        />,
      );
      const lines = container.querySelectorAll("svg.text-lax-fg");
      expect(lines).toHaveLength(2);
      for (const line of lines) {
        expect(line.getAttribute("class")).not.toMatch(/success|warning|danger|muted/);
      }
      expect(container.querySelector("[data-metric-delta]")?.className).toContain("lax-success");
    },
  );
});
