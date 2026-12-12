// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendPhoneCodeAction = vi.fn();
const removePhoneAction = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/application/account-identity-actions.server", () => ({
  removePhoneAction: (...args: unknown[]) => removePhoneAction(...args),
  sendPhoneCodeAction: (...args: unknown[]) => sendPhoneCodeAction(...args),
  verifyPhoneAction: vi.fn(),
}));

const { PhoneEditor } = await import("./phone-editor.client");

const liveRegions = () =>
  screen.getAllByRole("status").filter((el) => el.hasAttribute("data-lax-live"));

describe("PhoneEditor live feedback", () => {
  beforeEach(() => {
    sendPhoneCodeAction.mockReset();
    removePhoneAction.mockReset();
  });
  afterEach(cleanup);

  it("keeps a live region mounted before and after a message, with the notice inside", async () => {
    removePhoneAction.mockResolvedValue({ status: "ok", message: "Phone number removed." });
    render(<PhoneEditor phone="+447700900123" phoneVerified returnTo="/account/profile" />);
    const [live] = liveRegions();
    expect(live?.textContent).toBe("");
    fireEvent.click(screen.getByRole("button", { name: /Remove/ }));
    const dialog = await screen.findByRole("dialog");
    const confirm = Array.from(dialog.querySelectorAll("button")).at(-1) as HTMLElement;
    await act(async () => {
      fireEvent.click(confirm);
    });
    expect(live?.isConnected).toBe(true);
    expect(live?.textContent).toBe("Phone number removed.");
    expect(live?.querySelector('[data-tone="success"]')).not.toBeNull();
  });

  it("shows a removal failure in the dialog as a field error", async () => {
    removePhoneAction.mockResolvedValue({ status: "error", message: "Try again." });
    render(<PhoneEditor phone="+447700900123" phoneVerified returnTo="/account/profile" />);
    fireEvent.click(screen.getByRole("button", { name: /Remove/ }));
    const dialog = await screen.findByRole("dialog");
    const confirm = Array.from(dialog.querySelectorAll("button")).at(-1) as HTMLElement;
    await act(async () => {
      fireEvent.click(confirm);
    });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Try again.");
    expect(alert.className).toContain("lax-field-error");
  });
});
