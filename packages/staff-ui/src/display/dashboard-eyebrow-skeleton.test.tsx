import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DashboardEyebrowSkeleton } from "./dashboard-eyebrow-skeleton.js";

describe("DashboardEyebrowSkeleton", () => {
  it("holds the date's place without drawing a date or being announced", () => {
    const { container } = render(<DashboardEyebrowSkeleton />);
    expect(container.textContent).toBe("");
    expect(container.querySelector("time")).toBeNull();
    expect(screen.queryByRole("paragraph")).toBeNull();
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });
});
