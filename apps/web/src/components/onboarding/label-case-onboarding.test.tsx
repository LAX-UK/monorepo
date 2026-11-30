import { capsStyleInSource, elementsWithCapsStyle } from "@/test/label-case";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BuyerOnboardingShell } from "./buyer-onboarding-shell";
import { OrgOnboardingSidebar } from "./org-onboarding-sidebar";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

/** Bid's onboarding flows: buyer, identity and organisation (TCM-14). */
const ONBOARDING_SOURCES = [
  "components/kyc/identity-onboarding-shell.tsx",
  "components/onboarding/org-onboarding-sidebar.tsx",
  "components/onboarding/buyer-onboarding-shell.tsx",
  "app/(task)/onboarding/identity/page.tsx",
  "app/(task)/onboarding/organisation/org-onboarding-shell.tsx",
  "app/(task)/onboarding/recommendations/page.tsx",
];

describe("Bid onboarding headings and labels are sentence case (TCM-14)", () => {
  it("no onboarding source sets capitals or caps tracking", () => {
    expect(ONBOARDING_SOURCES.flatMap(capsStyleInSource)).toEqual([]);
  });

  it("the buyer onboarding title is a level-one heading, as written", () => {
    const { container } = render(
      <BuyerOnboardingShell title="Recommended lots" description="Picked for you.">
        <p>Body</p>
      </BuyerOnboardingShell>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Recommended lots" })).toBeVisible();
    expect(elementsWithCapsStyle(container)).toEqual([]);
  });

  it("the organisation sidebar keeps its step headings, as written", () => {
    const { container } = render(
      <OrgOnboardingSidebar activeStepKey="details" subkind={null} completedSteps={["type"]} />,
    );
    expect(screen.getByRole("heading", { level: 3, name: "Details" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Organisation type" }),
    ).toBeInTheDocument();
    expect(elementsWithCapsStyle(container)).toEqual([]);
  });
});
