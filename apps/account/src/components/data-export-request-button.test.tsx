// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const replace = vi.fn();
const requestDataExportAction = vi.fn();
const assign = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, replace }) }));
vi.mock("@/server/application/data-export-actions.server", () => ({
  requestDataExportAction: () => requestDataExportAction(),
}));

const { RequestDataExportButton } = await import("./data-export-request-button.client");

async function settle() {
  await act(async () => {});
}

describe("RequestDataExportButton", () => {
  beforeEach(() => {
    requestDataExportAction.mockReset();
    refresh.mockReset();
    replace.mockReset();
    assign.mockReset();
    Object.defineProperty(window, "location", { value: { assign }, configurable: true });
  });
  afterEach(cleanup);

  it("sends the person through signing in again, back to this page to finish the request", async () => {
    requestDataExportAction.mockResolvedValue({ status: "reauth_required" });
    render(<RequestDataExportButton />);
    fireEvent.click(screen.getByRole("button", { name: "Request your data" }));
    await settle();
    const confirm = await screen.findByRole("dialog", { name: "Confirm it's you" });
    expect(confirm.textContent).toContain("before you ask for a copy of your data");
    // The browser blocks the window, so Continue falls back to the full-page sign-in.
    vi.spyOn(window, "open").mockReturnValue(null);
    fireEvent.click(within(confirm).getByRole("button", { name: "Continue" }));
    const href = String(assign.mock.calls[0]?.[0]);
    expect(href).toContain("/api/auth/login?");
    expect(decodeURIComponent(href)).toContain("returnTo=/account/privacy/download?resume=request");
    expect(href).toContain("intent=reauth");
  });

  it("on return, only prompts and focuses the button: nothing is requested by opening the link", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    render(<RequestDataExportButton resume />);
    await settle();
    expect(requestDataExportAction).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Request your data" }));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "auto" });
    expect(
      screen.getByText("Confirmed. Press Request your data to send your request."),
    ).toBeTruthy();
  });

  it("on return, the press itself requests once and refreshes to show progress", async () => {
    requestDataExportAction.mockResolvedValue({ status: "requested" });
    render(<RequestDataExportButton resume />);
    fireEvent.click(screen.getByRole("button", { name: "Request your data" }));
    await settle();
    expect(requestDataExportAction).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/account/privacy/download");
    expect(assign).not.toHaveBeenCalled();
  });

  it("on return, says so instead of looping when the sign-in is still too old", async () => {
    requestDataExportAction.mockResolvedValue({ status: "reauth_required" });
    render(<RequestDataExportButton resume />);
    fireEvent.click(screen.getByRole("button", { name: "Request your data" }));
    await settle();
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("nothing was requested");
  });

  it("on return, only the first press is the resumed one: a second opens the confirm dialog", async () => {
    requestDataExportAction.mockResolvedValue({ status: "reauth_required" });
    render(<RequestDataExportButton resume />);
    const button = screen.getByRole("button", { name: "Request your data" });
    fireEvent.click(button);
    await settle();
    expect(screen.queryByRole("dialog", { name: "Confirm it's you" })).toBeNull();
    fireEvent.click(button);
    await settle();
    expect(await screen.findByRole("dialog", { name: "Confirm it's you" })).toBeTruthy();
  });

  it("names the button's own label in the prompts", async () => {
    requestDataExportAction.mockResolvedValue({ status: "reauth_required" });
    render(<RequestDataExportButton resume label="Request a new copy" />);
    const button = screen.getByRole("button", { name: "Request a new copy" });
    expect(screen.getByText(/Press Request a new copy to send/)).toBeTruthy();
    expect(button.getAttribute("aria-describedby")).toBe(screen.getByText(/Press Request/).id);
    fireEvent.click(button);
    await settle();
    expect(screen.getByRole("alert").textContent).toContain(
      "Press Request a new copy to try again",
    );
  });

  it("states the date a person can ask again when over the limit", async () => {
    requestDataExportAction.mockResolvedValue({
      status: "limited",
      message: "You can ask again from 20 November 2026.",
    });
    render(<RequestDataExportButton />);
    fireEvent.click(screen.getByRole("button", { name: "Request your data" }));
    await settle();
    expect(screen.getByText(/ask again from 20 November 2026/)).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it("never pretends a failure was a request", async () => {
    requestDataExportAction.mockResolvedValue({ status: "error", message: "Nothing was changed." });
    render(<RequestDataExportButton />);
    fireEvent.click(screen.getByRole("button", { name: "Request your data" }));
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("Nothing was changed.");
    expect(replace).not.toHaveBeenCalled();
  });
});
