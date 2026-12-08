import { AccountRouteError } from "@/components/dashboard/primitives/account-route-error";
import { ACCOUNT_LOAD_ERROR } from "@/lib/dashboard/dashboard-copy";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reportRouteError = vi.fn();

vi.mock("@/lib/observability/use-report-route-error", () => ({
  reportRouteError: (error: Error) => reportRouteError(error),
}));
vi.mock("@/components/layout/account-switcher/use-account-home-link", () => ({
  useAccountHomeLink: () => ({ href: "/home", label: "Go to my account" }),
}));

describe("AccountRouteError", () => {
  beforeEach(() => reportRouteError.mockClear());

  it("renders the kit route state with the segment's own title and reports once", () => {
    const error = Object.assign(new Error("boom"), { digest: "d1" });
    const reset = vi.fn();
    render(<AccountRouteError error={error} reset={reset} {...ACCOUNT_LOAD_ERROR.bids} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "We couldn’t load your bids" }),
    ).toBeTruthy();
    expect(screen.getByText(ACCOUNT_LOAD_ERROR.bids.description)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to my account" })).toHaveAttribute("href", "/home");
    expect(document.body.textContent).toContain("d1");
    expect(reportRouteError).toHaveBeenCalledTimes(1);
  });

  it("keeps account titles free of straight apostrophes, 'Please' and trailing full stops", () => {
    for (const { title, description } of Object.values(ACCOUNT_LOAD_ERROR)) {
      expect(title).not.toContain("'");
      expect(title).not.toMatch(/\.$/);
      expect(`${title} ${description}`).not.toContain("Please");
    }
  });
});
