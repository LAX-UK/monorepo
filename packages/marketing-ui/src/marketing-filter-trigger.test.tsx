import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingFilterTrigger } from "./marketing-filter-trigger.js";

describe("MarketingFilterTrigger", () => {
  it("reads Filters by default", () => {
    render(<MarketingFilterTrigger />);
    expect(screen.getByRole("button")).toHaveTextContent("Filters");
  });

  it("takes its own label and announces the active count", () => {
    render(<MarketingFilterTrigger label="Filter and sort" activeCount={2} />);
    const button = screen.getByRole("button", { name: "Filter and sort 2 active filters" });
    expect(button).toHaveTextContent("Filter and sort");
    expect(button).toHaveTextContent("2");
  });

  it("is the kit's secondary button at the row height, with an ink count", () => {
    render(<MarketingFilterTrigger activeCount={3} />);
    const button = screen.getByRole("button");
    expect(button).toHaveClass("h-lax-control-md", "lax-target", "rounded-lax-control", "border");
    expect(button).not.toHaveClass("rounded-full");
    expect(screen.getByText("3")).toHaveClass("bg-lax-ink", "text-lax-on-ink");
  });

  it("shows no count when no filter is applied", () => {
    render(<MarketingFilterTrigger activeCount={0} />);
    expect(screen.getByRole("button")).toHaveTextContent(/^Filters$/);
  });
});
