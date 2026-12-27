import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScrollRowWithArrows, scrollRowStep } from "./scroll-row-arrows.js";

type Geometry = { scrollWidth: number; clientWidth: number };

/** jsdom has no layout: give the scroller the sizes a browser would measure. */
function stubGeometry({ scrollWidth, clientWidth }: Geometry) {
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(scrollWidth);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(clientWidth);
}

function renderRow() {
  return render(
    <ScrollRowWithArrows aria-label="Departments">
      <a href="/a">A</a>
    </ScrollRowWithArrows>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe("scrollRowStep", () => {
  it("moves most of a screen, back or forward", () => {
    expect(scrollRowStep(500, "forward")).toBe(400);
    expect(scrollRowStep(500, "back")).toBe(-400);
  });
});

describe("ScrollRowWithArrows", () => {
  it("shows no arrows while the chips fit", () => {
    stubGeometry({ scrollWidth: 300, clientWidth: 300 });
    renderRow();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows only the next arrow at the start of an overflowing row", () => {
    stubGeometry({ scrollWidth: 900, clientWidth: 300 });
    renderRow();
    expect(screen.getByRole("button", { name: "Scroll forward" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Scroll back" })).toBeNull();
  });

  it("hides the arrows from touch screens and the tab order", () => {
    stubGeometry({ scrollWidth: 900, clientWidth: 300 });
    renderRow();
    const next = screen.getByRole("button", { name: "Scroll forward" });
    expect(next.className).toContain("hidden");
    expect(next.className).toContain("pointer:fine");
    expect(next).toHaveAttribute("tabindex", "-1");
  });

  it("scrolls the row when an arrow is pressed", () => {
    stubGeometry({ scrollWidth: 900, clientWidth: 300 });
    const scrollBy = vi.fn();
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: false })),
    );
    const { container } = renderRow();
    const row = container.querySelector<HTMLElement>("[data-scroll-row]");
    if (!row) throw new Error("no row");
    row.scrollBy = scrollBy;
    fireEvent.click(screen.getByRole("button", { name: "Scroll forward" }));
    expect(scrollBy).toHaveBeenCalledWith({ left: 240, behavior: "smooth" });
  });

  it("scrolls without animation for a person who asks for less motion", () => {
    stubGeometry({ scrollWidth: 900, clientWidth: 300 });
    const scrollBy = vi.fn();
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true })),
    );
    const { container } = renderRow();
    const row = container.querySelector<HTMLElement>("[data-scroll-row]");
    if (!row) throw new Error("no row");
    row.scrollBy = scrollBy;
    fireEvent.click(screen.getByRole("button", { name: "Scroll forward" }));
    expect(scrollBy).toHaveBeenCalledWith({ left: 240, behavior: "auto" });
  });
});
