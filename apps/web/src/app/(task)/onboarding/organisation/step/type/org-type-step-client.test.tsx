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

  it("puts the missing choice on the group: invalid, described by the error, focused", () => {
    render(<OrgTypeStepClient subkinds={SUBKINDS} fresh={false} />);
    submit();
    const group = screen.getByRole("radiogroup", { name: "Organisation type" });
    const error = screen.getByText("Please choose an organisation type.");
    expect(error).toHaveAttribute("id", "org-type-error");
    expect(group).toHaveAttribute("aria-invalid", "true");
    expect(group).toHaveAttribute("aria-describedby", "org-type-error");
    expect(group).toContainElement(document.activeElement as HTMLElement);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Dealer" }));
    expect(screen.queryByText("Please choose an organisation type.")).not.toBeInTheDocument();
    expect(group).not.toHaveAttribute("aria-invalid");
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
