import DisputesError from "@/app/admin/(finance)/disputes/error";
import PaymentsError from "@/app/admin/(finance)/payments/error";
import SettlementError from "@/app/admin/(finance)/payouts/settlement/error";
import DashboardError from "@/app/admin/(platform)/(dashboard)/error";
import AmlError from "@/app/admin/(platform)/compliance/aml/error";
import ConditionReportsError from "@/app/admin/(platform)/condition-reports/error";
import PlatformError from "@/app/admin/(platform)/error";
import SavedRepliesError from "@/app/admin/(platform)/inbox/saved-replies/error";
import SavedRepliesLoading from "@/app/admin/(platform)/inbox/saved-replies/loading";
import LegalEntityError from "@/app/admin/(platform)/legal-entities/[id]/error";
import AccessReviewError from "@/app/admin/(platform)/staff/access/error";
import AccessReviewLoading from "@/app/admin/(platform)/staff/access/loading";
import WorksError from "@/app/admin/(platform)/works/error";
import AdminRouteError from "@/components/admin/admin-route-error";
import { ADMIN_SERVER_ERROR_MESSAGE } from "@/lib/admin/admin-route-error-message";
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
  ["Home", DashboardError],
  ["Works", WorksError],
] as const;

describe("Bid admin route errors use the staff kit", () => {
  it.each(boundaries)("%s: the title is the nav label", (label, Boundary) => {
    render(<Boundary error={new Error("boom")} reset={vi.fn()} />);
    expect(
      screen.getByRole("heading", { level: 1, name: `${label} could not load` }),
    ).toBeInTheDocument();
  });

  it("goes back to /admin as 'Back to Home', then Try again resets", () => {
    const reset = vi.fn();
    render(<PaymentsError error={new Error("boom")} reset={reset} />);

    expect(screen.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/admin");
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

describe("route error labels", () => {
  it.each([
    ["Access review", AccessReviewError],
    ["Saved replies", SavedRepliesError],
    ["Settlement run", SettlementError],
    ["Legal entity", LegalEntityError],
  ] as const)("%s: the title is the page's label", (label, Boundary) => {
    render(<Boundary error={new Error("boom")} reset={vi.fn()} />);
    expect(
      screen.getByRole("heading", { level: 1, name: `${label} could not load` }),
    ).toBeInTheDocument();
  });

  it("access review and saved replies loading skeletons match their real table headers", () => {
    const headers = (ui: React.ReactElement) => {
      const { container, unmount } = render(ui);
      const found = [...container.querySelectorAll("th")].map((th) => th.textContent);
      unmount();
      return found;
    };
    expect(headers(<AccessReviewLoading />)).toEqual(
      expect.arrayContaining([
        "Staff member",
        "Roles",
        "Next role ends",
        "Last sign-in",
        "Account",
      ]),
    );
    expect(headers(<SavedRepliesLoading />)).toEqual(
      expect.arrayContaining(["Title", "Reply", "Updated"]),
    );
  });
});

describe("route error description", () => {
  it("uses the shared admin message, never the raw error, outside development", () => {
    render(<PaymentsError error={new Error("secret db detail")} reset={vi.fn()} />);
    expect(document.body.textContent).not.toContain("secret db detail");
    expect(screen.getByText(ADMIN_SERVER_ERROR_MESSAGE)).toBeInTheDocument();
  });
});
