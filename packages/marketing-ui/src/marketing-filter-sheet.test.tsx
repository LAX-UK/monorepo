import { fireEvent, render, screen } from "@testing-library/react";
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
  it("defaults to Filters, Clear all and Show results", () => {
    open();
    expect(screen.getAllByText("Filters").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Clear all" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Show results" }).length).toBeGreaterThan(0);
  });

  it("lets a caller give the count in the button", () => {
    const onApply = vi.fn();
    open({ applyLabel: "Show 12 results", onApply });
    fireEvent.click(screen.getAllByRole("button", { name: "Show 12 results" })[0] as HTMLElement);
    expect(onApply).toHaveBeenCalledTimes(1);
  });
});
