import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CompareDelta } from "./compare-delta.js";

describe("CompareDelta", () => {
  it("draws a positive delta in the shared success tone in both themes", () => {
    render(<CompareDelta label="+12%" tone="positive" />);
    const delta = screen.getByText("+12%");
    expect(delta).toHaveClass("text-[var(--lax-success-fg,var(--color-on-success-container))]");
    expect(delta.className).not.toMatch(/lot-orange|emerald|dark:/);
  });
});
