import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageSkeleton, Skeleton } from "./index.js";
import type { PageSkeletonVariant } from "./index.js";

const VARIANTS: PageSkeletonVariant[] = ["grid", "table", "detail", "split", "dashboard"];

describe("Skeleton", () => {
  it("is hidden from assistive technology and pulses as the shared skeleton", () => {
    const { container } = render(<Skeleton />);
    const bar = container.firstElementChild as HTMLElement;
    expect(bar).toHaveAttribute("aria-hidden", "true");
    expect(bar.className).toContain("lax-skeleton");
    expect(bar.className).toContain("lax-bar");
  });

  it("takes the card radius as a block, and a passed class still wins", () => {
    const { container } = render(<Skeleton shape="block" className="h-10 rounded-full" />);
    const block = container.firstElementChild as HTMLElement;
    expect(block.className).toContain("rounded-full");
    expect(block.className).not.toContain("rounded-lax-card");
  });

  it("passes native attributes through", () => {
    const { container } = render(<Skeleton data-testid="bar" style={{ width: 12 }} />);
    expect(container.querySelector("[data-testid='bar']")).not.toBeNull();
  });
});

describe("PageSkeleton", () => {
  it.each(VARIANTS)("draws the %s page as one named busy status", (variant) => {
    const { container } = render(<PageSkeleton variant={variant} label="Loading artworks" />);
    const status = screen.getByRole("status", { name: "Loading artworks" });
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveAttribute("data-variant", variant);
    const placeholders = container.querySelectorAll(".lax-skeleton");
    expect(placeholders.length).toBeGreaterThan(3);
    for (const placeholder of placeholders) {
      expect(placeholder).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("is a grid and says only Loading by default", () => {
    render(<PageSkeleton />);
    expect(screen.getByRole("status", { name: "Loading" })).toHaveAttribute("data-variant", "grid");
  });

  it("draws the toolbar only when asked", () => {
    const count = (toolbar: boolean) =>
      render(<PageSkeleton variant="table" toolbar={toolbar} />).container.querySelectorAll(
        ".lax-skeleton",
      ).length;
    expect(count(true)).toBe(count(false) + 3);
  });

  it("paints a grid card's picture on the paper mat", () => {
    const { container } = render(<PageSkeleton variant="grid" />);
    expect(container.querySelectorAll(".bg-lax-paper")).toHaveLength(6);
  });

  it("takes a class for the host's width and spacing", () => {
    render(<PageSkeleton className="max-w-3xl" />);
    expect(screen.getByRole("status")).toHaveClass("max-w-3xl");
  });
});
