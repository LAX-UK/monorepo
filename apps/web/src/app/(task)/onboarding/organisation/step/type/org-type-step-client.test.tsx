import { OrgTypeStepClient } from "@/app/(task)/onboarding/organisation/step/type/org-type-step-client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));
const complete = vi.hoisted(() => vi.fn());
vi.mock("@/app/(task)/onboarding/organisation/onboarding-actions", () => ({
  postOrgOnboardingStepCompleteAction: complete,
}));

const SUBKINDS = [
  { value: "gallery", label: "Gallery" },
  { value: "dealer", label: "Dealer" },
] as never;

const submit = () => fireEvent.click(screen.getByRole("button", { name: "Continue" }));

describe("OrgTypeStepClient", () => {
  beforeEach(() => {
    push.mockReset();
    complete.mockReset();
  });

  it("asks for a choice before moving on, announced, without calling the server", () => {
    render(<OrgTypeStepClient subkinds={SUBKINDS} fresh={false} />);
    submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Please choose an organisation type.");
    expect(complete).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("carries the chosen type to the next step when the organisation is not saved yet", async () => {
    render(<OrgTypeStepClient subkinds={SUBKINDS} fresh={false} />);
    fireEvent.click(screen.getByRole("radio", { name: "Dealer" }));
    submit();
    await waitFor(() => expect(push).toHaveBeenCalledOnce());
    expect(push.mock.calls[0]?.[0]).toContain("subkind=dealer");
    expect(complete).not.toHaveBeenCalled();
  });

  it("completes the step on the server for a saved organisation and shows a refusal", async () => {
    complete.mockResolvedValue({ ok: false, error: "Could not save this step." });
    render(
      <OrgTypeStepClient
        subkinds={SUBKINDS}
        entityId="le-1"
        fresh={false}
        initialSubkind={"gallery" as never}
      />,
    );
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save this step.");
    expect(complete).toHaveBeenCalledWith("le-1", "type");
    expect(push).not.toHaveBeenCalled();
  });

  it("names the group by the visible heading rather than new copy", () => {
    render(<OrgTypeStepClient subkinds={SUBKINDS} fresh={false} />);
    const heading = screen.getByRole("heading", { name: "Organisation type" });
    const group = screen.getByRole("radiogroup");
    expect(group).toHaveAttribute("aria-labelledby", heading.id);
    expect(group).not.toHaveAttribute("aria-label");
    expect(screen.getByRole("radiogroup", { name: "Organisation type" })).toBe(group);
  });

  it("holds a locked type: the other choices are disabled", () => {
    render(
      <OrgTypeStepClient
        subkinds={SUBKINDS}
        entityId="le-1"
        fresh={false}
        initialSubkind={"gallery" as never}
        subkindLocked
      />,
    );
    expect(screen.getByRole("radio", { name: "Gallery" })).toBeEnabled();
    expect(screen.getByRole("radio", { name: "Dealer" })).toBeDisabled();
  });
});
