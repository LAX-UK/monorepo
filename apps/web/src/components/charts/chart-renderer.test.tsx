// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChartRenderer } from "./chart-renderer";

describe("ChartRenderer", () => {
  it("says there is no data for an empty series", () => {
    render(<ChartRenderer kind="bar" data={[]} />);
    expect(screen.getByText("No data")).toBeInTheDocument();
  });

  it("says there is no data for a donut of zeros", () => {
    render(<ChartRenderer kind="donut" data={[{ label: "a", value: 0 }]} />);
    expect(screen.getByText("No data")).toBeInTheDocument();
  });
});
