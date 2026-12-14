import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BuyerOnboardingRouteError } from "./buyer-onboarding-route-error";

const reportRouteError = vi.fn();

vi.mock("@/lib/observability/use-report-route-error", () => ({
  reportRouteError: (error: Error) => reportRouteError(error),
}));

describe("BuyerOnboardingRouteError", () => {
  it("offers retry and a safe dashboard exit", () => {
    const reset = vi.fn();
    render(
      <BuyerOnboardingRouteError
        title="Couldn’t load your interests"
        detail="Your progress is safe."
        reset={reset}
        error={new Error("boom")}
      />,
    );

    expect(screen.getByRole("heading", { name: /couldn’t load your interests/i })).toBeVisible();
    expect(screen.getByText("Your progress is safe.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: /go to my bids/i })).toHaveAttribute("href", "/home");
  });

  it("reports the route error for observability", () => {
    const error = Object.assign(new Error("boom"), { digest: "abc" });
    render(
      <BuyerOnboardingRouteError
        title="Couldn’t load your interests"
        detail="Try again in a moment."
        reset={vi.fn()}
        error={error}
      />,
    );
    expect(reportRouteError).toHaveBeenCalledWith(error);
  });
});
