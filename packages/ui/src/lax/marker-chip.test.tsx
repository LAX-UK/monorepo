import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkerChip } from "./marker-chip.js";

describe("MarkerChip", () => {
  it("shows its words, outlined and unfilled", () => {
    render(<MarkerChip>Bidding on somewhere</MarkerChip>);
    const chip = screen.getByText("Bidding on somewhere");
    expect(chip.className).toContain("border");
    expect(chip.className).not.toMatch(/\bbg-/);
  });

  it("draws the arrow only for another site, and hides it from assistive technology", () => {
    const { container, rerender } = render(<MarkerChip>Here</MarkerChip>);
    expect(container.querySelector("svg")).toBeNull();
    rerender(<MarkerChip outbound>There</MarkerChip>);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});
