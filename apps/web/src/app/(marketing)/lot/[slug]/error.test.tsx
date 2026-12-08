import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LotError from "./error";

const reportRouteError = vi.fn();

vi.mock("@/lib/observability/use-report-route-error", () => ({
  reportRouteError: (error: Error) => reportRouteError(error),
}));

describe("lot route error", () => {
  beforeEach(() => {
    reportRouteError.mockClear();
  });

  it("shows the kit state with the lot title, retry and the way to the current auctions", () => {
    const error = Object.assign(new Error("boom"), { digest: "abc123" });
    render(<LotError error={error} reset={() => {}} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "We couldn’t load this lot" }),
    ).toBeTruthy();
    expect(
      screen.getByText("This is on our side. Your bids are safe. Try again in a moment."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Current auctions" })).toHaveAttribute(
      "href",
      "/sales",
    );
    expect(document.body.textContent).toContain("abc123");
    expect(reportRouteError).toHaveBeenCalledTimes(1);
    expect(reportRouteError).toHaveBeenCalledWith(error);
  });
});
