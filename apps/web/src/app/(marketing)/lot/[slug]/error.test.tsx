import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LotError from "./error";

const reportRouteError = vi.fn();
let params: { slug?: string } = { slug: "winter-sale" };

vi.mock("@/lib/observability/use-report-route-error", () => ({
  reportRouteError: (error: Error) => reportRouteError(error),
}));
vi.mock("next/navigation", () => ({ useParams: () => params }));

describe("lot route error", () => {
  beforeEach(() => {
    reportRouteError.mockClear();
    params = { slug: "winter-sale" };
  });

  it("shows the kit state with the lot title, retry and the way back to the sale", () => {
    const error = Object.assign(new Error("boom"), { digest: "abc123" });
    render(<LotError error={error} reset={() => {}} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "We couldn’t load this lot" }),
    ).toBeTruthy();
    expect(
      screen.getByText("This is on our side. Your bids are safe. Try again in a moment."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to the sale" })).toHaveAttribute(
      "href",
      "/sales/winter-sale",
    );
    expect(document.body.textContent).toContain("abc123");
    expect(reportRouteError).toHaveBeenCalledTimes(1);
    expect(reportRouteError).toHaveBeenCalledWith(error);
  });

  it("falls back to the Bid home without a sale slug", () => {
    params = {};
    render(<LotError error={new Error("boom")} reset={() => {}} />);
    expect(screen.getByRole("link", { name: "Go to the LAX Bid home page" })).toHaveAttribute(
      "href",
      "/",
    );
  });
});
