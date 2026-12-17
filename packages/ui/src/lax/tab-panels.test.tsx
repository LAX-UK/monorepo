import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Tabs } from "./index.js";

const items = [
  {
    id: "a",
    label: "Sale A",
    detail: "Closes in 2 days",
    name: "Sale A",
    panel: <p>Panel A</p>,
  },
  { id: "b", label: "Sale B", panel: <p>Panel B</p> },
  { id: "c", label: "Sale C", panel: <p>Panel C</p> },
];

function Harness({ trailing }: { trailing?: boolean }) {
  const [value, setValue] = useState("a");
  return (
    <Tabs
      label="Sales"
      items={items}
      value={value}
      onValueChange={setValue}
      trailing={trailing ? <a href="/all">All sales</a> : undefined}
    />
  );
}

describe("Tabs", () => {
  it("names tabs, marks one selected and links each to its panel", () => {
    render(<Harness />);
    expect(screen.getByRole("tablist", { name: "Sales" })).toBeInTheDocument();
    const tab = screen.getByRole("tab", { name: "Sale A" });
    expect(tab).toHaveAttribute("aria-selected", "true");
    expect(tab.getAttribute("aria-controls")).toBe(
      screen.getByRole("tabpanel", { name: "Sale A" }).id,
    );
  });

  it("describes a tab by its detail without making the detail part of its name", () => {
    render(<Harness />);
    const tab = screen.getByRole("tab", { name: "Sale A" });
    expect(tab).toHaveAccessibleDescription("Closes in 2 days");
    expect(screen.getByRole("tab", { name: "Sale B" })).not.toHaveAttribute("aria-describedby");
  });

  it("does not describe a tab that has no name by its own detail", () => {
    render(
      <Tabs
        label="Sales"
        value="a"
        onValueChange={() => {}}
        items={[{ id: "a", label: "Sale A", detail: "Closes in 2 days", panel: <p>A</p> }]}
      />,
    );
    expect(screen.getByRole("tab")).not.toHaveAttribute("aria-describedby");
  });

  it("keeps every panel mounted but exposes only the active one", () => {
    render(<Harness />);
    const inertPanels = () =>
      screen.getAllByRole("tabpanel", { hidden: true }).filter((p) => p.hasAttribute("inert"));
    expect(inertPanels()).toHaveLength(2);
    expect(screen.getByText("Panel B")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Sale B" }));
    expect(inertPanels().map((p) => p.textContent)).toEqual(["Panel A", "Panel C"]);
  });

  it("moves with arrow keys, Home and End, with one tab stop", () => {
    render(<Harness />);
    const a = screen.getByRole("tab", { name: /Sale A/ });
    fireEvent.keyDown(a, { key: "ArrowLeft" });
    const c = screen.getByRole("tab", { name: "Sale C" });
    expect(c).toHaveAttribute("aria-selected", "true");
    expect(c).toHaveFocus();
    expect(a).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(c, { key: "Home" });
    expect(screen.getByRole("tab", { name: /Sale A/ })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(a, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Sale B" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Sale B" }), { key: "End" });
    expect(screen.getByRole("tab", { name: "Sale C" })).toHaveAttribute("aria-selected", "true");
  });

  it("keeps the trailing link outside the tablist", () => {
    render(<Harness trailing />);
    expect(screen.getByRole("tablist").querySelector("a")).toBeNull();
    expect(screen.getAllByText("All sales").length).toBeGreaterThan(0);
  });

  it("keeps the focus ring whole and the line inside the bar's padding", () => {
    render(<Harness trailing />);
    const tablist = screen.getByRole("tablist", { name: "Sales" });
    const scroller = tablist.closest("[data-scroll-row]");
    expect(scroller).toHaveClass("-m-[4px]", "p-[4px]");
    const line = scroller?.parentElement;
    expect(line).toHaveClass("border-b");
    expect(line?.parentElement).not.toHaveClass("border-b");
  });

  it("keeps the trailing link beside the tabs, outside the scrolling row", () => {
    render(<Harness trailing />);
    const link = screen.getByRole("link", { name: "All sales" });
    expect(link.closest("[data-scroll-row]")).toBeNull();
  });

  it("marks panels for the fade only after the reader switches, never on first paint", () => {
    render(<Harness />);
    for (const p of screen.getAllByRole("tabpanel", { hidden: true })) {
      expect(p).not.toHaveAttribute("data-lax-motion");
    }
    fireEvent.click(screen.getByRole("tab", { name: "Sale B" }));
    const active = screen.getByRole("tabpanel", { name: "Sale B" });
    expect(active).toHaveAttribute("data-lax-motion", "tabpanel");
    expect(active).toHaveAttribute("data-state", "active");
    expect(
      screen
        .getAllByRole("tabpanel", { hidden: true })
        .filter((p) => p !== active)
        .every((p) => p.getAttribute("data-state") === "inactive"),
    ).toBe(true);
  });
});
