import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Count } from "./count-badge.js";

describe("Count", () => {
  it("shows the number with thousands separators", () => {
    render(<Count value={1284} />);
    expect(screen.getByText("1,284")).toBeInTheDocument();
  });

  it("goes compact above 99,999 so a tab keeps its size", () => {
    render(<Count value={312_000} />);
    expect(screen.getByText("312k")).toBeInTheDocument();
  });

  it("reads 99+ above max and the number at or below it", () => {
    const { rerender } = render(<Count value={100} max={99} />);
    expect(screen.getByText("99+")).toBeInTheDocument();
    rerender(<Count value={99} max={99} />);
    expect(screen.getByText("99")).toBeInTheDocument();
    rerender(<Count value={5} max={99} />);
    expect(screen.getByText("5")).toBeInTheDocument();
  });

  it("shows a dash for a value that is not a number", () => {
    render(<Count value={Number.NaN} />);
    expect(screen.getByText("\u2014")).toBeInTheDocument();
  });

  it("is neutral by default and inked when it needs attention", () => {
    const { rerender } = render(<Count value={3} />);
    expect(screen.getByText("3")).toHaveClass("bg-lax-neutral-bg", "text-lax-neutral-fg");
    rerender(<Count value={3} tone="attention" />);
    expect(screen.getByText("3")).toHaveClass("bg-lax-ink", "text-lax-on-ink");
    expect(screen.getByText("3")).not.toHaveClass("bg-lax-neutral-bg");
  });

  it("reads its label after the number for assistive technology only", () => {
    render(<Count value={3} label="waiting" />);
    const label = screen.getByText("waiting");
    expect(label).toHaveClass("sr-only");
    expect(label.parentElement).toHaveTextContent("3 waiting");
  });

  it("adds no label element without one", () => {
    const { container } = render(<Count value={3} />);
    expect(container.querySelector(".sr-only")).toBeNull();
  });

  it("merges a className after its own", () => {
    render(<Count value={3} className="ml-2 h-6" />);
    const badge = screen.getByText("3");
    expect(badge).toHaveClass("ml-2", "h-6", "rounded-full");
    expect(badge).not.toHaveClass("h-5");
  });
});
