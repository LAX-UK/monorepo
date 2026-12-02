import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DashboardErrorAlert } from "./dashboard-error-alert";

describe("DashboardErrorAlert", () => {
  it("announces the failure as an alert named by its title", () => {
    render(
      <DashboardErrorAlert
        title="Documents couldn't be loaded"
        message="This is on our side. Try again in a moment."
      />,
    );
    const notice = screen.getByRole("alert", { name: "Documents couldn't be loaded" });
    expect(notice).toHaveAttribute("data-tone", "danger");
    expect(notice).toHaveTextContent("This is on our side. Try again in a moment.");
  });

  it("is a polite status when the caller asks for one, and shows its retry control", () => {
    render(
      // biome-ignore lint/a11y/useSemanticElements: `role` is this component's own prop, not markup
      <DashboardErrorAlert title="Members couldn't be loaded" message="On our side." role="status">
        <button type="button">Try again</button>
      </DashboardErrorAlert>,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("renders its title at the heading level it is given, h2 by default", () => {
    const { rerender } = render(<DashboardErrorAlert title="Failed" message="Try again." />);
    expect(screen.getByRole("heading", { level: 2, name: "Failed" })).toBeVisible();
    rerender(<DashboardErrorAlert title="Failed" headingLevel="h3" message="Try again." />);
    expect(screen.getByRole("heading", { level: 3, name: "Failed" })).toBeVisible();
  });
});
