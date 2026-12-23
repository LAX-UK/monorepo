import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageSkeleton } from "./page-skeleton.js";
import type { PageSkeletonVariant } from "./page-skeleton.js";
import { Skeleton } from "./skeleton.js";

const VARIANTS: PageSkeletonVariant[] = ["grid", "table", "detail", "split", "dashboard"];

describe("Skeleton", () => {
  it("is hidden from assistive technology and pulses as the shared skeleton", () => {
    const { container } = render(<Skeleton />);
    const bar = container.firstElementChild as HTMLElement;
    expect(bar).toHaveAttribute("aria-hidden", "true");
    expect(bar.className).toContain("lax-skeleton");
    expect(bar.className).toContain("lax-bar");
  });
});

describe("PageSkeleton", () => {
  it.each(VARIANTS)("draws the %s page as one named busy status", (variant) => {
    const { container } = render(<PageSkeleton variant={variant} label="Loading artworks" />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Loading artworks");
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
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(/^Loading$/);
    expect(status).toHaveAttribute("data-variant", "grid");
  });

  it("keeps one grid column on phones unless baseColumns asks for two", () => {
    const { container, rerender } = render(<PageSkeleton variant="grid" />);
    expect(container.querySelector(".grid-cols-1")).not.toBeNull();
    rerender(<PageSkeleton variant="grid" baseColumns={2} />);
    expect(container.querySelector(".grid-cols-2")).not.toBeNull();
    expect(container.querySelector(".grid-cols-1")).toBeNull();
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

  it("holds the layout in an aria-hidden sibling of the announced label", () => {
    const { container } = render(<PageSkeleton label="Loading lots" />);
    const status = screen.getByRole("status");
    expect(status.querySelector("output")).toBeNull();
    const [label, layout] = Array.from(status.children);
    expect(label).toHaveClass("sr-only");
    expect(layout).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelectorAll(".lax-skeleton").length).toBeGreaterThan(0);
  });

  it("takes a class for the host's width and spacing", () => {
    render(<PageSkeleton className="max-w-3xl" />);
    expect(screen.getByRole("status")).toHaveClass("max-w-3xl");
  });

  it("draws the page's own shape under the same single status", () => {
    const { container } = render(
      <PageSkeleton label="Loading security">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-24 w-full" />
      </PageSkeleton>,
    );
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(/^Loading security$/);
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveAttribute("data-variant", "custom");
    expect(container.querySelectorAll(".lax-skeleton")).toHaveLength(2);
    expect(container.querySelector("[aria-hidden='true'] .lax-skeleton")).not.toBeNull();
  });
});
