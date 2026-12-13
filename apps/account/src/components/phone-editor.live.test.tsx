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

  it("announces the code-sent notice through the same live region the idle view used", async () => {
    sendPhoneCodeAction.mockResolvedValue({ status: "ok", message: "Code sent." });
    render(<PhoneEditor phone={null} phoneVerified={false} returnTo="/account/profile" />);
    const [live] = liveRegions();
    fireEvent.click(screen.getByRole("button", { name: /phone/i }));
    fireEvent.change(await screen.findByLabelText("Phone number"), {
      target: { value: "+44 7700 900123" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    });
    await screen.findByLabelText("Verification code");
    expect(live?.isConnected).toBe(true);
    expect(liveRegions()).toHaveLength(1);
    expect(live?.textContent).toBe("Code sent.");
    // The notice carries no role of its own, so it is announced once, by the region.
    expect(live?.querySelector("[role]")).toBeNull();
    expect(screen.queryAllByText("Code sent.")).toHaveLength(1);
  });

  it("shows a number error under its field, not in the live region", async () => {
    render(<PhoneEditor phone={null} phoneVerified={false} returnTo="/account/profile" />);
    fireEvent.click(screen.getByRole("button", { name: /phone/i }));
    fireEvent.change(await screen.findByLabelText("Phone number"), { target: { value: "abc" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    });
    expect(screen.getAllByText(/country code/).length).toBeGreaterThan(0);
    expect(liveRegions()[0]?.textContent).toBe("");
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
