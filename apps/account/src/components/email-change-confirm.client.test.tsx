// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const confirmEmailChangeAction = vi.fn();

vi.mock("@/server/application/account-identity-actions.server", () => ({
  confirmEmailChangeAction: (token: string) => confirmEmailChangeAction(token),
}));

const { EmailChangeConfirm } = await import("./email-change-confirm.client");

describe("EmailChangeConfirm", () => {
  beforeEach(() => confirmEmailChangeAction.mockReset());
  afterEach(cleanup);

  it("announces a failed confirmation in a danger notice, with the same words", async () => {
    confirmEmailChangeAction.mockResolvedValue({
      status: "error",
      message: "This link has expired.",
    });
    render(<EmailChangeConfirm token="abc" signInHref="/sign-in" />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm email change" }));
    await act(async () => {});
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("This link has expired.");
    expect(alert.getAttribute("data-tone")).toBe("danger");
    expect(confirmEmailChangeAction).toHaveBeenCalledWith("abc");
  });

  it("shows no message before the button is pressed", () => {
    render(<EmailChangeConfirm token="abc" signInHref="/sign-in" />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
