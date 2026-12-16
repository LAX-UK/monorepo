import { OrgOnboardingShell } from "@/app/(task)/onboarding/organisation/org-onboarding-shell";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/onboarding/organisation/type",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/onboarding/org-onboarding-sidebar", () => ({
  OrgOnboardingSidebar: () => null,
}));

function renderShell(initialEntityId: string | null, initialDisplayName: string | null) {
  return render(
    <OrgOnboardingShell
      initialEntityId={initialEntityId}
      initialFresh={false}
      initialDisplayName={initialDisplayName}
      initialCompletedSteps={[]}
      initialSubkind={null}
      initialStepKey={null}
    >
      <p>step</p>
    </OrgOnboardingShell>,
  );
}

describe("OrgOnboardingShell organisation name", () => {
  it("reads 'Loading…' to a screen reader while a saved organisation has no name yet", () => {
    renderShell("le-1", null);
    expect(screen.getByText("Loading…")).toHaveClass("sr-only");
    expect(screen.queryByText("Loading organisation name")).toBeNull();
  });

  it("shows the name once known, and 'New organisation' with no entity", () => {
    const { unmount } = renderShell("le-1", "Acme Gallery");
    expect(screen.getByText("Acme Gallery")).toBeInTheDocument();
    unmount();
    renderShell(null, null);
    expect(screen.getByText("New organisation")).toBeInTheDocument();
  });
});
