import { UnsubscribeForm } from "@/components/auth/unsubscribe-form";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const confirmUnsubscribe = vi.fn();

vi.mock("@/lib/data/http/email-unsubscribe.client", () => ({
  confirmUnsubscribe: (token: string) => confirmUnsubscribe(token),
}));

describe("UnsubscribeForm", () => {
  beforeEach(() => confirmUnsubscribe.mockReset());
  afterEach(cleanup);

  it("announces a failed confirmation in an alert notice", async () => {
    confirmUnsubscribe.mockResolvedValue({ ok: false, error: "This link has expired." });
    render(<UnsubscribeForm token="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm unsubscribe" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("This link has expired.");
    expect(alert.getAttribute("data-tone")).toBe("danger");
  });

  it("confirms the change in a status notice and offers the settings link", async () => {
    confirmUnsubscribe.mockResolvedValue({ ok: true });
    render(<UnsubscribeForm token="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm unsubscribe" }));
    await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Your email preference has been updated.");
    expect(status.getAttribute("data-tone")).toBe("success");
    expect(screen.getByRole("link", { name: "Manage all preferences" }).getAttribute("href")).toBe(
      "/settings#alerts",
    );
  });
});
