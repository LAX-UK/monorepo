/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingLoadMore } from "./marketing-load-more";

function renderLoadMore(shown: number, total: number) {
  return render(
    <MarketingLoadMore
      shown={shown}
      total={total}
      page={1}
      pageSize={12}
      basePath="/sales/spring/1"
      unitLabel="lots"
    />,
  );
}

const bar = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("[data-progress-bar]") as HTMLElement;

describe("MarketingLoadMore progress bar (TCM-22)", () => {
  it("is the kit bar: the same square 5px track, its fill sliding with transform, not width", () => {
    const { container } = renderLoadMore(12, 40);
    const track = bar(container);
    expect(track).toHaveClass("h-[5px]", "w-full", "rounded-none", "bg-surface-container-high");
    const fill = track.firstElementChild as HTMLElement;
    expect(fill).toHaveClass("rounded-none", "bg-on-surface", "transition-transform");
    expect(fill.className).not.toMatch(/transition-\[width\]/);
    expect(fill.style.width).toBe("");
    expect(fill.style.transform).toBe(
      "translateX(calc(max(30%, var(--lax-progress-min, 0px)) - 100%))",
    );
  });

  it("does not move under reduced motion", () => {
    const fill = bar(renderLoadMore(12, 40).container).firstElementChild;
    expect(fill).toHaveClass("motion-reduce:transition-none");
  });

  it("keeps the count in words and the bar out of the accessibility tree", () => {
    const { container } = renderLoadMore(12, 40);
    expect(screen.getByText(/Showing 12\/40/)).toHaveTextContent("30% of lots loaded");
    expect(bar(container)).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("fills the track once everything is shown, and stays empty with nothing to show", () => {
    const full = bar(renderLoadMore(40, 40).container).firstElementChild as HTMLElement;
    expect(full.style.transform).toBe("translateX(0%)");
    const empty = bar(renderLoadMore(0, 0).container).firstElementChild as HTMLElement;
    expect(empty.style.transform).toBe("translateX(-100%)");
  });
});
