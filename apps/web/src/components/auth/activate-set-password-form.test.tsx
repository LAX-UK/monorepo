import { ActivateSetPasswordForm } from "@/components/auth/activate-set-password-form";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(""),
}));

const setupPassword = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/hooks/use-connected-accounts", () => ({
  useConnectedAccounts: () => ({ state: { hasPassword: false }, loading: false, setupPassword }),
}));
vi.mock("@/lib/auth/use-app-session", () => ({
  useAppSession: () => ({ user: { email: "ada@example.com" } }),
}));

const submit = () => fireEvent.click(screen.getByRole("button", { name: "Save password" }));

describe("ActivateSetPasswordForm", () => {
  beforeEach(() => {
    replace.mockReset();
    setupPassword.mockReset();
  });

  it("shows a focused summary above the form that links to each invalid field", async () => {
    document.title = "Set a password";
    render(<ActivateSetPasswordForm serverConfirmedNoPassword />);
    submit();

    const summary = await screen.findByRole("alert", { name: "There is a problem" });
    await waitFor(() => expect(summary).toHaveFocus());
    expect(summary.compareDocumentPosition(screen.getByLabelText("Password"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(
      screen.getByRole("link", { name: "Password must be at least 12 characters" }),
    ).toHaveAttribute("href", "#set-password-new");
    expect(screen.getByRole("link", { name: "Confirm your new password" })).toHaveAttribute(
      "href",
      "#set-password-confirm",
    );
    expect(document.title).toBe("Error: Set a password");
    expect(setupPassword).not.toHaveBeenCalled();
  });

  it("keeps the inline error on each field, invalid and described by it", async () => {
    render(<ActivateSetPasswordForm serverConfirmedNoPassword />);
    submit();
    await screen.findByRole("alert", { name: "There is a problem" });

    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("id", "set-password-new");
    expect(password).toHaveAttribute("aria-invalid", "true");
    const describedBy = password.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(describedBy)).toHaveTextContent(
      "Password must be at least 12 characters",
    );
    const confirm = screen.getByLabelText("Confirm password");
    expect(confirm).toHaveAttribute("aria-invalid", "true");
    expect(
      document.getElementById(confirm.getAttribute("aria-describedby") ?? ""),
    ).toHaveTextContent("Confirm your new password");
  });

  it("leaves a server refusal in its own banner, outside the summary", async () => {
    setupPassword.mockResolvedValue({ ok: false, error: "Could not set a password." });
    render(<ActivateSetPasswordForm serverConfirmedNoPassword />);
    const strong = "correct horse battery staple 42";
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: strong } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: strong } });
    submit();
    expect(await screen.findByText("Could not set a password.")).toBeInTheDocument();
    expect(screen.queryByRole("alert", { name: "There is a problem" })).not.toBeInTheDocument();
  });
});
