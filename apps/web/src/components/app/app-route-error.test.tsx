import { AppRouteError } from "@/components/app/app-route-error";
import { SessionLookupTransientError } from "@/lib/auth/session-lookup-error";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reportRouteError = vi.fn();

vi.mock("@/lib/observability/use-report-route-error", () => ({
  reportRouteError: (error: Error) => reportRouteError(error),
}));

describe("AppRouteError", () => {
  beforeEach(() => reportRouteError.mockClear());

  it("renders the shared error state with retry and the default way home", () => {
    render(<AppRouteError error={new Error("boom")} reset={() => {}} />);

    expect(screen.getByRole("heading", { level: 1, name: "Something went wrong" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to the LAX Bid home page" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.body.textContent).not.toContain("Please");
  });

  it("uses the given home link and reports the error once", () => {
    const error = new Error("boom");
    render(
      <AppRouteError error={error} reset={() => {}} homeHref="/home" homeLabel="Open overview" />,
    );

    expect(screen.getByRole("link", { name: "Open overview" })).toHaveAttribute("href", "/home");
    expect(reportRouteError).toHaveBeenCalledTimes(1);
    expect(reportRouteError).toHaveBeenCalledWith(error);
  });

  it("names a session lookup failure", () => {
    render(<AppRouteError error={new SessionLookupTransientError()} reset={() => {}} />);

    expect(screen.getByRole("heading", { name: "We couldn’t confirm your session" })).toBeTruthy();
    expect(screen.getByText("Your sign-in is still saved. Try again in a moment.")).toBeTruthy();
  });
});
