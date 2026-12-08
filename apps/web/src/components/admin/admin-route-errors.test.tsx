import DisputesError from "@/app/admin/(finance)/disputes/error";
import PaymentsError from "@/app/admin/(finance)/payments/error";
import DashboardError from "@/app/admin/(platform)/(dashboard)/error";
import AmlError from "@/app/admin/(platform)/compliance/aml/error";
import ConditionReportsError from "@/app/admin/(platform)/condition-reports/error";
import PlatformError from "@/app/admin/(platform)/error";
import AdminRouteError from "@/components/admin/admin-route-error";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { reportRouteError } = vi.hoisted(() => ({ reportRouteError: vi.fn() }));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/lib/observability/use-report-route-error", () => ({
  reportRouteError,
  useReportRouteError: () => {},
}));

afterEach(() => vi.clearAllMocks());

const boundaries = [
  ["AML screening", AmlError],
  ["Condition reports", ConditionReportsError],
  ["Disputes", DisputesError],
  ["Payments", PaymentsError],
  ["Dashboard", DashboardError],
] as const;

describe("Bid admin route errors use the staff kit", () => {
  it.each(boundaries)("%s: the title is the nav label", (label, Boundary) => {
    render(<Boundary error={new Error("boom")} reset={vi.fn()} />);
    expect(
      screen.getByRole("heading", { level: 1, name: `${label} could not load` }),
    ).toBeInTheDocument();
  });

  it("goes back to /admin as 'Back to overview', then Try again resets", () => {
    const reset = vi.fn();
    render(<PaymentsError error={new Error("boom")} reset={reset} />);

    expect(screen.getByRole("link", { name: "Back to overview" })).toHaveAttribute(
      "href",
      "/admin",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("reports the error once through the existing reporter", () => {
    const error = new Error("boom");
    const { rerender } = render(<PaymentsError error={error} reset={vi.fn()} />);
    rerender(<PaymentsError error={error} reset={vi.fn()} />);
    expect(reportRouteError).toHaveBeenCalledTimes(1);
    expect(reportRouteError).toHaveBeenCalledWith(error);
  });

  it("the platform and shared fallbacks have no made-up wording", () => {
    for (const Boundary of [PlatformError, AdminRouteError]) {
      const { unmount } = render(<Boundary error={new Error("boom")} reset={vi.fn()} />);
      expect(screen.getByRole("heading", { name: "This page could not load" })).toBeInTheDocument();
      const text = document.body.textContent ?? "";
      for (const old of [
        "Platform admin error",
        "Back to admin home",
        "cockpit",
        "Back to Overview",
      ]) {
        expect(text).not.toContain(old);
      }
      unmount();
    }
  });
});
