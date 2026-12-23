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
  const steps = (container: HTMLElement) =>
    figure(container)
      .className.split(" ")
      .filter((token) => /text-lax-\d/.test(token));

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

  it("keeps staff cells at 20px and steps down in a narrow cell", () => {
    const { container } = render(<MetricCell item={{ id: "lots", label: "Lots", value: "12" }} />);
    const staff = steps(container).filter((token) => !token.startsWith("in-data"));
    expect(staff).toEqual(["text-lax-16", "@min-[10.5rem]:text-lax-20"]);
  });

  it("offers a 24px display step from 12rem that still steps down below it", () => {
    const { container } = render(
      <MetricCell size="display" item={{ id: "hammer", label: "Hammer", value: "£261,900.00" }} />,
    );
    const staff = steps(container).filter((token) => !token.startsWith("in-data"));
    expect(staff).toEqual([
      "text-lax-16",
      "@min-[10.5rem]:text-lax-20",
      "@min-[12rem]:text-lax-24",
    ]);
  });

  it("gives client cells steps that follow the padding they have", () => {
    for (const size of ["default", "display"] as const) {
      const { container, unmount } = render(
        <MetricCell size={size} item={{ id: "lots", label: "Lots", value: "£11,000.00" }} />,
      );
      const client = steps(container)
        .filter((token) => token.startsWith("in-data-[lax-density=client]"))
        .map((token) => token.replace("in-data-[lax-density=client]:", ""));
      expect(client).toEqual([
        "max-sm:@min-[12rem]:text-lax-24",
        "max-sm:@min-[13.5rem]:text-lax-28",
        "sm:@min-[10.5rem]:text-lax-16",
        "sm:@min-[11.5rem]:text-lax-20",
        "sm:@min-[13rem]:text-lax-24",
        "sm:@min-[14.75rem]:text-lax-28",
      ]);
      unmount();
    }
  });

  it("pads client cells 16px on phones and 24px from 640px", () => {
    const { container } = render(<MetricCell item={{ id: "lots", label: "Lots", value: "12" }} />);
    const className = container.querySelector("dl")?.className ?? "";
    expect(className).toContain("in-data-[lax-density=client]:px-6");
    expect(className).toContain("in-data-[lax-density=client]:max-sm:px-4");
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

describe("MetricCell tone", () => {
  const cases = [
    { tone: "neutral", chip: "lax-neutral", icon: "text-lax-muted", bar: null, word: null },
    { tone: "positive", chip: "lax-success", icon: "text-lax-success-fg", bar: null, word: null },
    {
      tone: "attention",
      chip: "lax-danger",
      icon: "text-lax-warning-fg",
      bar: "bg-lax-warning-dot",
      word: "Needs attention",
    },
    {
      tone: "critical",
      chip: "lax-neutral",
      icon: "text-lax-danger-fg",
      bar: "bg-lax-danger-dot",
      word: "Critical",
    },
  ] as const;

  it.each(cases)("shows $tone on the chip, icon and bar, with the trend in ink", (c) => {
    const direction = c.chip === "lax-danger" ? "down" : "up";
    const chipTone = {
      "lax-neutral": "neutral",
      "lax-success": "positive",
      "lax-danger": "negative",
    }[c.chip] as "neutral" | "positive" | "negative";
    const { container } = render(
      <MetricCell
        item={{
          id: c.tone,
          label: c.tone,
          value: "5",
          tone: c.tone,
          icon: <svg data-testid="icon" />,
          trend,
          comparison: { text: "4%", direction, tone: chipTone },
        }}
      />,
    );
    const lines = container.querySelectorAll("svg.text-lax-fg");
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(line.getAttribute("class")).not.toMatch(/success|warning|danger|muted/);
    }
    expect(container.querySelector("[data-metric-delta]")?.className).toContain(c.chip);
    expect(container.querySelector("dt span[aria-hidden]")?.className).toContain(c.icon);
    const bar = container.querySelector("span.absolute.inset-x-0.top-0");
    if (c.bar) expect(bar?.className).toContain(c.bar);
    else expect(bar).toBeNull();
    const spoken = container.querySelector("dt .sr-only");
    if (c.word) expect(spoken).toHaveTextContent(c.word);
    else expect(spoken).toBeNull();
  });
});

describe("MetricCell hint tone", () => {
  it("draws a warning hint in the warning colour", () => {
    const { getByText } = render(
      <MetricCell
        item={{ id: "a", label: "Bids", value: "12", hint: "Unusually high", hintTone: "warning" }}
      />,
    );
    expect(getByText("Unusually high").className).toContain("text-lax-warning-fg");
  });
});
