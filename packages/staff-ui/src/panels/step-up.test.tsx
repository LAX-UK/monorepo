import { STAFF_STEP_UP_REQUIRED } from "@auction/identity-contracts/staff-step-up";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  STAFF_STEP_UP_FAILED,
  StepUpDialog,
  StepUpNotice,
  isStaffStepUpRequired,
  useStaffStepUp,
} from "./step-up.js";

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not lay out or paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("isStaffStepUpRequired", () => {
  it("recognises the shared step-up code in any of the shapes actions return", () => {
    expect(isStaffStepUpRequired(STAFF_STEP_UP_REQUIRED)).toBe(true);
    expect(isStaffStepUpRequired({ errorCode: STAFF_STEP_UP_REQUIRED })).toBe(true);
    expect(isStaffStepUpRequired({ error: STAFF_STEP_UP_REQUIRED })).toBe(true);
    expect(isStaffStepUpRequired({ code: STAFF_STEP_UP_REQUIRED })).toBe(true);
  });

  it("leaves every other failure to the caller", () => {
    expect(isStaffStepUpRequired({ error: "forbidden" })).toBe(false);
    expect(isStaffStepUpRequired(undefined)).toBe(false);
    expect(isStaffStepUpRequired(null)).toBe(false);
  });
});

describe("useStaffStepUp", () => {
  it("opens “Confirm it’s you” for a step-up failure and starts the fresh sign-in", () => {
    const onReauthenticate = vi.fn();
    const { result } = renderHook(() => useStaffStepUp({ onReauthenticate }));
    let handled = false;
    act(() => {
      handled = result.current.handle({ errorCode: STAFF_STEP_UP_REQUIRED }, "issue £4,210.00");
    });
    expect(handled).toBe(true);
    render(result.current.dialog);
    const dialog = screen.getByRole("dialog", { name: "Confirm it’s you" });
    expect(dialog).toHaveTextContent("To issue £4,210.00, sign in again.");
    expect(dialog).toHaveTextContent("sign-in from the last 15 minutes");
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    expect(onReauthenticate).toHaveBeenCalled();
  });

  it("opens with the failure inline, not a toast, when the fresh sign-in already ran", () => {
    const { result } = renderHook(() =>
      useStaffStepUp({ onReauthenticate: vi.fn(), alreadyReauthenticated: () => true }),
    );
    act(() => {
      result.current.handle(STAFF_STEP_UP_REQUIRED, "change this role");
    });
    render(result.current.dialog);
    const dialog = screen.getByRole("dialog", { name: "Confirm it’s you" });
    const alert = screen.getByRole("alert");
    expect(dialog).toContainElement(alert);
    expect(alert).toHaveTextContent(STAFF_STEP_UP_FAILED.title);
    expect(alert).toHaveTextContent(STAFF_STEP_UP_FAILED.detail);
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
  });

  it("opens without an error when no fresh sign-in ran", () => {
    const { result } = renderHook(() =>
      useStaffStepUp({ onReauthenticate: vi.fn(), alreadyReauthenticated: () => false }),
    );
    act(() => {
      result.current.handle(STAFF_STEP_UP_REQUIRED);
    });
    render(result.current.dialog);
    expect(screen.getByRole("dialog")).toHaveTextContent("Sign in again to continue.");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not handle other failures", () => {
    const { result } = renderHook(() => useStaffStepUp({ onReauthenticate: vi.fn() }));
    expect(result.current.handle({ error: "Amount too large" })).toBe(false);
    expect(result.current.pending).toBe(false);
  });
});

describe("StepUpDialog error", () => {
  it("shows a caller's message as a danger Notice above the reason", () => {
    render(
      <StepUpDialog
        open
        onOpenChange={vi.fn()}
        action="issue £4,210.00 in payouts"
        onReauthenticate={vi.fn()}
        error="That code did not match. Try again."
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveAttribute("data-tone", "danger");
    expect(alert).toHaveAccessibleName("That code did not match. Try again.");
  });

  it("shows nothing extra without an error", () => {
    render(<StepUpDialog open onOpenChange={vi.fn()} onReauthenticate={vi.fn()} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["without an error", undefined],
    ["with the standard error", true as const],
    ["with a caller's error", "That code did not match."],
  ])("has no axe violations %s", async (_name, error) => {
    render(
      <StepUpDialog
        open
        onOpenChange={vi.fn()}
        action="refund £20.00"
        onReauthenticate={vi.fn()}
        {...(error === undefined ? {} : { error })}
      />,
    );
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("StepUpNotice", () => {
  it("asks inline, with the way back in", () => {
    const onReauthenticate = vi.fn();
    render(<StepUpNotice action="change this role" onReauthenticate={onReauthenticate} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Confirm it’s you to change this role");
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    expect(onReauthenticate).toHaveBeenCalled();
  });
});

describe("StepUpNotice a11y", () => {
  it("has no axe violations", async () => {
    const { container } = render(<StepUpNotice action="publish" onReauthenticate={vi.fn()} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
