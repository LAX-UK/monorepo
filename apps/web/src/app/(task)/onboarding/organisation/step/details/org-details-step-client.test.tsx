import { OrgDetailsStepClient } from "@/app/(task)/onboarding/organisation/step/details/org-details-step-client";
import { ORG_DETAILS_ERRORS } from "@/lib/legal-entity/org-details-input";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

const actions = vi.hoisted(() => ({
  patchOrgOnboardingProfileAction: vi.fn(),
  postOrgOnboardingStepCompleteAction: vi.fn(),
  checkOrgNameAction: vi.fn(),
  createOrganizationAction: vi.fn(),
}));
vi.mock("@/app/(task)/onboarding/organisation/onboarding-actions", () => ({
  patchOrgOnboardingProfileAction: actions.patchOrgOnboardingProfileAction,
  postOrgOnboardingStepCompleteAction: actions.postOrgOnboardingStepCompleteAction,
}));
vi.mock("@/lib/legal-entity/organization-onboarding.actions", () => ({
  checkOrgNameAction: actions.checkOrgNameAction,
  createOrganizationAction: actions.createOrganizationAction,
}));

const submit = () => fireEvent.click(screen.getByRole("button", { name: "Continue" }));

describe("OrgDetailsStepClient", () => {
  beforeEach(() => {
    for (const action of Object.values(actions)) action.mockReset();
    push.mockReset();
    actions.patchOrgOnboardingProfileAction.mockResolvedValue({ ok: true });
    actions.postOrgOnboardingStepCompleteAction.mockResolvedValue({ ok: true });
  });

  it("leaves validation to the form and marks the optional fields", () => {
    const { container } = render(<OrgDetailsStepClient entityId="le-1" fresh={false} />);
    expect(container.querySelector("form")).toHaveAttribute("novalidate");
    expect(screen.getAllByText("Optional")).toHaveLength(4);
    expect(screen.getByLabelText(/Line 1/)).toHaveAttribute("autocomplete", "address-line1");
    expect(screen.getByLabelText(/Postcode/)).toHaveAttribute("autocomplete", "postal-code");
    expect(screen.getByLabelText(/Country/)).toHaveValue("United Kingdom");
  });

  it("names each missing field in a focused summary and under the field", async () => {
    render(<OrgDetailsStepClient entityId="le-1" fresh={false} />);
    submit();

    const summary = await screen.findByRole("alert", { name: "There is a problem" });
    await waitFor(() => expect(summary).toHaveFocus());
    for (const [message, id] of [
      [ORG_DETAILS_ERRORS.displayNameMissing, "org-display-name"],
      [ORG_DETAILS_ERRORS.line1Missing, "org-address-line1"],
      [ORG_DETAILS_ERRORS.cityMissing, "org-address-city"],
      [ORG_DETAILS_ERRORS.postalCodeMissing, "org-address-postcode"],
    ] as const) {
      expect(screen.getByRole("link", { name: message })).toHaveAttribute("href", `#${id}`);
      const control = document.getElementById(id);
      expect(control).toHaveAttribute("aria-invalid", "true");
      expect(control).toHaveAccessibleDescription(message);
    }
    expect(actions.patchOrgOnboardingProfileAction).not.toHaveBeenCalled();
  });

  it("clears a field's error as it is fixed", async () => {
    render(<OrgDetailsStepClient entityId="le-1" fresh={false} />);
    submit();
    await screen.findByRole("alert", { name: "There is a problem" });

    fireEvent.change(screen.getByLabelText(/Line 1/), { target: { value: "14 Riverside Walk" } });

    expect(screen.getByLabelText(/Line 1/)).not.toHaveAttribute("aria-invalid");
    expect(
      screen.queryByRole("link", { name: ORG_DETAILS_ERRORS.line1Missing }),
    ).not.toBeInTheDocument();
  });

  it("saves the country it shows and moves on", async () => {
    render(
      <OrgDetailsStepClient
        entityId="le-1"
        fresh={false}
        initialDisplayName="Hart & Rowe"
        initialAddress={{
          addressType: "registered_office",
          line1: "14 Riverside Walk",
          city: "London",
          postalCode: "SE1 9PP",
          country: "",
          isDefault: true,
        }}
      />,
    );
    submit();

    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(actions.patchOrgOnboardingProfileAction).toHaveBeenCalledWith(
      "le-1",
      expect.objectContaining({
        displayName: "Hart & Rowe",
        primaryAddress: expect.objectContaining({ country: "United Kingdom" }),
      }),
    );
  });
});
