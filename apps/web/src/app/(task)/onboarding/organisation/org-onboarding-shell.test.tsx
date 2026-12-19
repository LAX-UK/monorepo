import { OrgOnboardingShell } from "@/app/(task)/onboarding/organisation/org-onboarding-shell";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/onboarding/organisation/type",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/onboarding/org-onboarding-sidebar", () => ({
  OrgOnboardingSidebar: () => <aside data-testid="org-sidebar">Sidebar</aside>,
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

describe("OrgOnboardingShell steps", () => {
  it("lists every step in the kit stepper and marks the current one", () => {
    renderShell(null, null);
    const steps = screen.getByRole("navigation", { name: "Form steps" });
    const items = within(steps).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    const current = within(steps)
      .getAllByRole("button")
      .filter((button) => button.getAttribute("aria-current") === "step");
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("Organisation type");
  });

  it("announces the position with its time hint", () => {
    renderShell(null, null);
    const progress = screen.getAllByRole("group", { name: "Form progress" })[0];
    expect(progress).toHaveTextContent("Step 1 of 5 · Organisation type · ~2 min");
  });

  it("hides the bar where the numbered stepper shows, and keeps it on the phone", () => {
    const { container } = renderShell(null, null);
    const [phone, desktop] = screen.getAllByRole("group", { name: "Form progress" });
    expect(phone?.querySelector("[data-progress-fill]")).not.toBeNull();
    expect(desktop?.querySelector("[data-progress-fill]")).toBeNull();
    expect(container.querySelectorAll("[data-progress-fill]")).toHaveLength(1);
  });

  it("keeps the step-list trigger inline with the step text on the phone", () => {
    renderShell(null, null);
    const trigger = screen.getByRole("button", { name: "Open all steps" });
    const row = trigger.closest(".flex-row");
    expect(row).not.toBeNull();
    expect(row).not.toHaveClass("flex-col");
  });

  it("opens the step list from the phone trigger, with the sidebar below the steps", async () => {
    renderShell(null, null);
    fireEvent.click(screen.getByRole("button", { name: "Open all steps" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("navigation", { name: "Form steps" })).toBeInTheDocument();
    const sidebar = within(dialog).getByTestId("org-sidebar");
    expect(sidebar).toBeInTheDocument();
    expect(sidebar.parentElement).toHaveClass("border-t");
  });
});
