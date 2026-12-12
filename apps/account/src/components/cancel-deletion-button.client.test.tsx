// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cancelAccountDeletionAction = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/server/application/account-identity-actions.server", () => ({
  cancelAccountDeletionAction: () => cancelAccountDeletionAction(),
}));

const { CancelDeletionButton } = await import("./cancel-deletion-button.client");

async function press() {
  fireEvent.click(screen.getByRole("button", { name: "Cancel deletion" }));
  await act(async () => {});
}

describe("CancelDeletionButton", () => {
  beforeEach(() => {
    cancelAccountDeletionAction.mockReset();
    refresh.mockReset();
  });
  afterEach(cleanup);

  it("shows nothing until the action fails", () => {
    render(<CancelDeletionButton />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("announces the issuer's message in a danger notice", async () => {
    cancelAccountDeletionAction.mockResolvedValue({ status: "error", message: "Try again." });
    render(<CancelDeletionButton />);
    await press();
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Try again.");
    expect(alert.getAttribute("data-tone")).toBe("danger");
  });

  it("says the sign-in has ended", async () => {
    cancelAccountDeletionAction.mockResolvedValue({ status: "signed_out" });
    render(<CancelDeletionButton />);
    await press();
    expect(screen.getByRole("alert").textContent).toBe(
      "Your sign-in has ended. Sign in again, then cancel the deletion.",
    );
  });

  it("refreshes without a message when the deletion is cancelled", async () => {
    cancelAccountDeletionAction.mockResolvedValue({ status: "ok", message: "Done." });
    render(<CancelDeletionButton />);
    await press();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
