import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChartCard } from "./chart-card.js";
import { attachCharts } from "./chart-island-core.js";
import { StaffChartIsland } from "./chart-island.js";
import { ColumnChart } from "./columns.js";
import { MONEY_FORMAT, TrendChart } from "./trend-chart.js";

// jsdom has no PointerEvent: a mouse event with the same fields stands in for it.
if (!("PointerEvent" in window)) {
  class PointerEventStub extends MouseEvent {
    pointerType: string;
    constructor(type: string, init: MouseEventInit & { pointerType?: string } = {}) {
      super(type, init);
      this.pointerType = init.pointerType ?? "mouse";
    }
  }
  Object.defineProperty(window, "PointerEvent", { configurable: true, value: PointerEventStub });
}

const POINTS = [1, 2, 3].map((n) => ({
  heading: `Day ${n}`,
  tick: `${n}`,
  value: n * 10_000_000,
  ghostValue: n * 5_000_000,
  ghostLabel: `Before ${n}`,
  note: `Sales closed ${n}`,
}));

function Chart() {
  return (
    <>
      <StaffChartIsland />
      <ChartCard title="Sales">
        <TrendChart
          points={POINTS}
          slots={3}
          ghost={POINTS.map((p) => ({ value: p.ghostValue }))}
          name="Hammer"
          ghostName="Before"
          format={MONEY_FORMAT}
          summary="Hammer rose to £3,000 over 3 days."
        />
      </ChartCard>
    </>
  );
}

function plot(): HTMLElement {
  const element = screen.getByRole("group", { name: "Hammer rose to £3,000 over 3 days." });
  Object.defineProperty(element, "clientWidth", { configurable: true, value: 400 });
  element.getBoundingClientRect = () => ({
    left: 0,
    width: 400,
    top: 0,
    height: 240,
    right: 400,
    bottom: 240,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  return element;
}

const tip = () => document.querySelector<HTMLElement>("[data-chart-tip]");

describe("chart island", () => {
  it("is one tab stop per plot, labelled with a summary", () => {
    render(<Chart />);
    const element = plot();
    expect(element).toHaveAttribute("tabindex", "0");
    expect(document.querySelectorAll("[data-chart-plot]")).toHaveLength(1);
  });

  it("shows the latest point on focus, with the exact figures and the spoken change", () => {
    render(<Chart />);
    const element = plot();
    act(() => element.focus());
    expect(tip()).not.toHaveAttribute("hidden");
    expect(tip()).toHaveAttribute("aria-live", "polite");
    expect(tip()?.textContent).toContain("Day 3");
    expect(tip()?.textContent).toContain("£300,000");
    expect(tip()?.textContent).toContain("Before 3 £150,000");
    expect(tip()?.textContent).toContain("Sales closed 3");
    expect(tip()?.querySelector(".sr-only")?.textContent).toBe("Up 100%, better");
  });

  it("moves with the arrow keys, jumps with Home and End and closes on Escape", () => {
    render(<Chart />);
    const element = plot();
    act(() => element.focus());
    fireEvent.keyDown(element, { key: "ArrowLeft" });
    expect(tip()?.textContent).toContain("Day 2");
    fireEvent.keyDown(element, { key: "ArrowLeft" });
    fireEvent.keyDown(element, { key: "ArrowLeft" });
    expect(tip()?.textContent).toContain("Day 1");
    fireEvent.keyDown(element, { key: "ArrowRight" });
    expect(tip()?.textContent).toContain("Day 2");
    fireEvent.keyDown(element, { key: "End" });
    expect(tip()?.textContent).toContain("Day 3");
    fireEvent.keyDown(element, { key: "Home" });
    expect(tip()?.textContent).toContain("Day 1");
    fireEvent.keyDown(element, { key: "Escape" });
    expect(tip()).toHaveAttribute("hidden");
    expect(document.querySelector("[data-chart-cross]")).toHaveAttribute("hidden");
  });

  it("puts the crosshair on the nearest point under the pointer", () => {
    render(<Chart />);
    const element = plot();
    fireEvent.pointerMove(element, { clientX: 190, pointerType: "mouse" });
    expect(tip()?.textContent).toContain("Day 2");
    expect(document.querySelector<HTMLElement>("[data-chart-cross]")?.style.left).toBe("200px");
    fireEvent.pointerOut(element, { relatedTarget: document.body });
    expect(tip()).toHaveAttribute("hidden");
  });

  it("flips the tooltip away from the data near the right edge", () => {
    render(<Chart />);
    const element = plot();
    const box = tip() as HTMLElement;
    Object.defineProperty(box, "offsetWidth", { configurable: true, value: 120 });
    fireEvent.pointerMove(element, { clientX: 5, pointerType: "mouse" });
    expect(box.style.left).toBe("12px");
    fireEvent.pointerMove(element, { clientX: 395, pointerType: "mouse" });
    expect(box.style.left).toBe("268px");
  });

  it("keeps the phone readout in step with the tooltip", () => {
    render(<Chart />);
    const element = plot();
    fireEvent.pointerDown(element, { clientX: 5, pointerType: "touch" });
    const readout = document.querySelector("[data-chart-readout]");
    expect(readout?.children[0]?.textContent).toBe("Day 1");
    expect(readout?.children[1]?.textContent).toContain("£100,000");
    expect(readout?.children[1]?.textContent).toContain("▲ 100%");
    expect(readout?.children[1]?.textContent).not.toContain("Up 100%");
  });

  it("toggles between the chart and its table with a pressed button", () => {
    render(<Chart />);
    const button = screen.getByRole("button", { name: "Show as table" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    const table = document.querySelector<HTMLElement>("[data-chart-view=table]");
    const chart = document.querySelector<HTMLElement>("[data-chart-view=chart]");
    expect(table).toHaveAttribute("hidden");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveTextContent("Show as chart");
    expect(table).not.toHaveAttribute("hidden");
    expect(chart).toHaveAttribute("hidden");
    fireEvent.click(button);
    expect(button).toHaveTextContent("Show as table");
    expect(chart).not.toHaveAttribute("hidden");
  });

  it("marks the column under the pointer, for a column chart", () => {
    render(
      <>
        <StaffChartIsland />
        <ChartCard title="Dispatch">
          <ColumnChart
            columns={[3, 9, 4].map((value, index) => ({
              tick: `${index}`,
              heading: `Day ${index}`,
              value,
            }))}
            name="Parcels"
            format={{ compact: String, exact: String }}
            summary="Parcels by day."
          />
        </ChartCard>
      </>,
    );
    const element = screen.getByRole("group", { name: "Parcels by day." });
    element.getBoundingClientRect = () => ({
      left: 0,
      width: 300,
      top: 0,
      height: 100,
      right: 300,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    fireEvent.pointerMove(element, { clientX: 150, pointerType: "mouse" });
    expect(document.querySelector("[data-i='1']")).toHaveAttribute("data-on");
    fireEvent.pointerMove(element, { clientX: 20, pointerType: "mouse" });
    expect(document.querySelectorAll("[data-on]")).toHaveLength(1);
    expect(document.querySelector("[data-i='0']")).toHaveAttribute("data-on");
  });

  it("removes its listeners when it unmounts", () => {
    const view = render(<Chart />);
    const element = plot();
    view.unmount();
    document.body.append(element);
    fireEvent.keyDown(element, { key: "End" });
    expect(document.querySelector("[data-chart-tip]")).toHaveAttribute("hidden");
    element.remove();
  });

  it("does not rebuild the tooltip while the pointer stays on the same point", () => {
    render(<Chart />);
    const element = plot();
    fireEvent.pointerMove(element, { clientX: 190, pointerType: "mouse" });
    const first = tip()?.firstElementChild;
    fireEvent.pointerMove(element, { clientX: 195, pointerType: "mouse" });
    expect(tip()?.firstElementChild).toBe(first);
    fireEvent.pointerMove(element, { clientX: 5, pointerType: "mouse" });
    expect(tip()?.firstElementChild).not.toBe(first);
    expect(tip()?.textContent).toContain("Day 1");
  });

  it("shows the new figures when the data changes in place, as on a period switch", () => {
    render(<Chart />);
    const element = plot();
    fireEvent.pointerMove(element, { clientX: 5, pointerType: "mouse" });
    expect(tip()?.textContent).toContain("Day 1");
    const tips = JSON.parse(element.getAttribute("data-tips") ?? "[]") as string[][];
    tips[0] = ["Week 1", "\u0001£999\u0002999 pounds\u0001"];
    element.setAttribute("data-tips", JSON.stringify(tips));
    // Same point under the pointer: it must still be redrawn from the new data.
    fireEvent.pointerMove(element, { clientX: 5, pointerType: "mouse" });
    expect(tip()?.textContent).toContain("Week 1");
    expect(tip()?.textContent).toContain("£999");
    expect(tip()?.textContent).not.toContain("Day 1");
  });

  it("handles only Left, Right, Home and End, leaving Up and Down to the page", () => {
    render(<Chart />);
    const element = plot();
    act(() => element.focus());
    for (const key of ["ArrowUp", "ArrowDown"]) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      element.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(tip()?.textContent).toContain("Day 3");
    }
    const left = new KeyboardEvent("keydown", {
      key: "ArrowLeft",
      bubbles: true,
      cancelable: true,
    });
    element.dispatchEvent(left);
    expect(left.defaultPrevented).toBe(true);
  });

  it("binds once when two islands are mounted, and unbinds after the last unmounts", () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const first = attachCharts();
    const bound = add.mock.calls.length;
    const second = attachCharts();
    expect(add.mock.calls.length).toBe(bound);
    first();
    first();
    expect(remove).not.toHaveBeenCalled();
    second();
    expect(remove.mock.calls.length).toBe(bound);
    add.mockRestore();
    remove.mockRestore();
  });

  it("rebuilds the tooltip once per move with two islands mounted", () => {
    render(
      <>
        <StaffChartIsland />
        <Chart />
      </>,
    );
    const element = plot();
    const replace = vi.spyOn(tip() as HTMLElement, "replaceChildren");
    fireEvent.pointerMove(element, { clientX: 190, pointerType: "mouse" });
    expect(replace).toHaveBeenCalledTimes(1);
  });
});
