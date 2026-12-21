import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/admin/personal-dashboard/personal-dashboard-screen", () => ({
  PersonalDashboardScreen: (props: { name: string; returnTo: string; description?: string }) => (
    <p>{`screen:${props.name}:${props.returnTo}:${props.description}`}</p>
  ),
}));

import WorksError from "./error";
import AdminWorksPage, { metadata } from "./page";

describe("/admin/works", () => {
  it("is named Works in its tab, with its one-line description", () => {
    expect(metadata.title).toBe("Works");
    expect(metadata.description).toBe(
      "Every open task in your areas, then the numbers and what changed.",
    );
  });

  it("renders the shared screen as Works, returning to itself", () => {
    render(AdminWorksPage({ searchParams: Promise.resolve({}) }));
    expect(
      screen.getByText(
        "screen:Works:/admin/works:Every open task in your areas, then the numbers and what changed.",
      ),
    ).toBeInTheDocument();
  });

  it("has its own error boundary", () => {
    expect(typeof WorksError).toBe("function");
  });
});
