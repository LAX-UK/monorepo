import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { MarketingFilterSheet } from "./marketing-filter-sheet.js";

function open(props: Partial<ComponentProps<typeof MarketingFilterSheet>> = {}) {
  render(
    <MarketingFilterSheet
      open
      onOpenChange={() => {}}
      trigger={<button type="button">Open</button>}
      onApply={() => {}}
      onReset={() => {}}
      {...props}
    >
      <p>Options</p>
    </MarketingFilterSheet>,
  );
}

describe("MarketingFilterSheet words", () => {
  it("defaults to Filters, Reset all and Show results", () => {
    open();
    expect(screen.getAllByText("Filters").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Reset all" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Show results" }).length).toBeGreaterThan(0);
  });

  it("lets a caller give the count in the button", () => {
    const onApply = vi.fn();
    open({ applyLabel: "Show results (12)", onApply });
    fireEvent.click(screen.getAllByRole("button", { name: "Show results (12)" })[0] as HTMLElement);
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it("announces the number of results, not the button words", async () => {
    open({ applyLabel: "Show results (12)" });
    await waitFor(() => expect(screen.getByText("12 results")).toBeInTheDocument());
    expect(screen.queryByText("Show results (12)", { selector: "[aria-live]" })).toBeNull();
  });
});
