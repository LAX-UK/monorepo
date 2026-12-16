import { StepUpDialog } from "@/components/auth/step-up/step-up-dialog";
import type { IStepUpCoordinator } from "@/lib/auth/step-up/use-step-up-coordinator";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function coordinator(
  state: Partial<IStepUpCoordinator["state"]> & { mode: IStepUpCoordinator["state"]["mode"] },
) {
  const cancel = vi.fn();
  const value: IStepUpCoordinator = {
    state: { busy: false, error: null, ...state },
    request: vi.fn(),
    cancel,
  };
  return { value, cancel };
}

describe("StepUpDialog", () => {
  it("renders nothing while idle", () => {
    const { value } = coordinator({ mode: "idle" });
    render(<StepUpDialog coordinator={value} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks for the password again with the default description", () => {
    const { value } = coordinator({ mode: "password" });
    render(<StepUpDialog coordinator={value} />);
    const dialog = screen.getByRole("dialog", { name: "Confirm with your password" });
    expect(dialog).toHaveAccessibleDescription("Sign in again with your password to continue.");
    const link = screen.getByRole("link", { name: "Sign in again" });
    const href = new URL(link.getAttribute("href") ?? "", "http://localhost");
    expect(href.pathname).toBe("/api/auth/login");
    expect(href.searchParams.get("intent")).toBe("reauth");
    expect(href.searchParams.get("next")).toBe(
      `${window.location.pathname}${window.location.search}`,
    );
  });

  it("shows the coordinator's error as the description", () => {
    const { value } = coordinator({ mode: "password", error: "Too many attempts. Try later." });
    render(<StepUpDialog coordinator={value} />);
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription("Too many attempts. Try later.");
  });

  it("focuses Cancel on opening, as before the swap", () => {
    const { value } = coordinator({ mode: "password" });
    render(<StepUpDialog coordinator={value} />);
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("cancels from the Cancel button", () => {
    const { value, cancel } = coordinator({ mode: "password" });
    render(<StepUpDialog coordinator={value} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("cancels from the Close button", () => {
    const { value, cancel } = coordinator({ mode: "password" });
    render(<StepUpDialog coordinator={value} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("cancels on Escape", () => {
    const { value, cancel } = coordinator({ mode: "password" });
    render(<StepUpDialog coordinator={value} />);
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("keeps Tab inside the dialog: it wraps at both ends", () => {
    const { value } = coordinator({ mode: "password" });
    render(<StepUpDialog coordinator={value} />);
    const close = screen.getByRole("button", { name: "Close" });
    const cancel = screen.getByRole("button", { name: "Cancel" });
    const signIn = screen.getByRole("link", { name: "Sign in again" });
    signIn.focus();
    fireEvent.keyDown(signIn, { key: "Tab" });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(signIn).toHaveFocus();
    expect(cancel).toBeInTheDocument();
  });

  it("does not submit anything by itself: Sign in again is a plain link", () => {
    const { value, cancel } = coordinator({ mode: "password" });
    render(<StepUpDialog coordinator={value} />);
    const link = screen.getByRole("link", { name: "Sign in again" });
    expect(link.tagName).toBe("A");
    expect(link).not.toHaveAttribute("target");
    expect(cancel).not.toHaveBeenCalled();
  });

  it("offers a password set-up when the account has no credential", () => {
    const { value, cancel } = coordinator({ mode: "no_credential" });
    render(<StepUpDialog coordinator={value} />);
    const dialog = screen.getByRole("dialog", { name: "Add a password first" });
    expect(dialog).toHaveAccessibleDescription(
      /You signed in with Google or Apple — set a password in security settings to use this action\./,
    );
    expect(screen.getByRole("link", { name: "Set up a password" })).toHaveAttribute(
      "href",
      "/settings?tab=security#password-setup",
    );
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("cancels the set-password prompt from Cancel and Close", () => {
    const { value, cancel } = coordinator({ mode: "no_credential" });
    render(<StepUpDialog coordinator={value} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(cancel).toHaveBeenCalledTimes(2);
  });
});
