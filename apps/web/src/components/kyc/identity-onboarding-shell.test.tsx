import { IdentityOnboardingShell } from "@/components/kyc/identity-onboarding-shell";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/kyc/identity-onboarding-tracking", () => ({
  IdentityOnboardingViewTracker: () => null,
}));

describe("IdentityOnboardingShell progress", () => {
  it("shows the step line, what is next and the 24px gap below it", () => {
    render(
      <IdentityOnboardingShell step="why" title="Verify" description="Why we ask">
        <p>body</p>
      </IdentityOnboardingShell>,
    );
    const progress = screen.getByRole("group", { name: "Progress" });
    expect(progress).toHaveTextContent("Step 1 of 2 · Why verify · ~1 min");
    expect(progress).toHaveTextContent("Up next: Verify");
    expect(progress).toHaveClass("mb-6");
  });

  it("shows the lax bid lockup as a link home", () => {
    render(
      <IdentityOnboardingShell step="why" title="Verify" description="Why we ask">
        <p>body</p>
      </IdentityOnboardingShell>,
    );
    expect(screen.getByRole("link", { name: "lax bid home" })).toHaveAttribute("href", "/");
  });
});
