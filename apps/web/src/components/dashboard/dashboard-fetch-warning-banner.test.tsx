import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DashboardFetchWarningBanner } from "./dashboard-fetch-warning-banner";

describe("DashboardFetchWarningBanner", () => {
  it("is a polite status, not an alert, because it does not block the page", () => {
    render(<DashboardFetchWarningBanner title="Some details are missing" message="Try later." />);
    const notice = screen.getByRole("status", { name: "Some details are missing" });
    expect(notice).toHaveAttribute("data-tone", "warning");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(notice).not.toHaveAttribute("aria-live");
  });
});
