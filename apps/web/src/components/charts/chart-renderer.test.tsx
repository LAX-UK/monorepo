// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CHART_COLORS, ChartRenderer } from "./chart-renderer";

describe("ChartRenderer", () => {
  it("says there is no data for an empty series", () => {
    render(<ChartRenderer kind="bar" data={[]} />);
    expect(screen.getByText("No data")).toBeInTheDocument();
  });

  it("says there is no data for a donut of zeros", () => {
    render(<ChartRenderer kind="donut" data={[{ label: "a", value: 0 }]} />);
    expect(screen.getByText("No data")).toBeInTheDocument();
  });

  it("draws every series colour from a staff token, so it follows light and dark", () => {
    for (const colour of Object.values(CHART_COLORS)) {
      expect(colour).toMatch(/^var\(--color-staff-[a-z-]+\)$/);
    }
  });

  it("keeps the source free of fixed brand colours", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/components/charts/chart-renderer.tsx", "utf8");
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b|BRAND_COLORS|--color-lax-/);
  });
});
