import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAdminStepUp } from "./staff-step-up.client";

const GUARD_KEY = "lax:hosted-reauth-attempted-at";

let handle: ReturnType<typeof useAdminStepUp>["handle"];

function Harness() {
  const stepUp = useAdminStepUp();
  handle = stepUp.handle;
  return stepUp.dialog;
}

const ask = (failure: Parameters<typeof handle>[0], action?: string) => {
  let handled = false;
  act(() => {
    handled = handle(failure, action);
  });
  return handled;
};

describe("useAdminStepUp", () => {
  const assign = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    vi.stubGlobal("location", {
      ...window.location,
      pathname: "/admin/clients/user-one",
      search: "?tab=security",
      assign,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    assign.mockReset();
  });

  it("leaves other failures to the caller and opens nothing", () => {
    render(<Harness />);
    expect(ask({ errorCode: "forbidden", error: "Not allowed" })).toBe(false);
    expect(ask(undefined)).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  it("opens Confirm it's you for step_up_required, naming the action, and stays on the page", () => {
    render(<Harness />);
    expect(ask({ errorCode: "step_up_required" }, "change this role")).toBe(true);
    const dialog = screen.getByRole("dialog", { name: "Confirm it’s you" });
    expect(dialog).toHaveTextContent("To change this role, sign in again.");
    expect(dialog).toHaveTextContent("Actions like this need a sign-in from the last 15 minutes.");
    expect(assign).not.toHaveBeenCalled();
  });

  it("recognises the code on `error`, `code` or a bare string", () => {
    render(<Harness />);
    expect(ask({ error: "step_up_required" })).toBe(true);
    expect(ask({ code: "step_up_required" })).toBe(true);
    expect(ask("step_up_required")).toBe(true);
  });

  it("Cancel closes the dialog without leaving the page", () => {
    render(<Harness />);
    ask({ errorCode: "step_up_required" }, "start a support session");
    const dialog = screen.getByRole("dialog", { name: "Confirm it’s you" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  it("Sign in again asks the issuer for a fresh sign-in and returns to this page", () => {
    render(<Harness />);
    ask({ errorCode: "step_up_required" }, "change this role");
    const dialog = screen.getByRole("dialog", { name: "Confirm it’s you" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign in again" }));
    expect(assign).toHaveBeenCalledWith(
      "/api/auth/login?intent=reauth&next=%2Fadmin%2Fclients%2Fuser-one%3Ftab%3Dsecurity",
    );
    expect(sessionStorage.getItem(GUARD_KEY)).not.toBeNull();
  });

  it("shows the failure inline, not a loop, when a fresh sign-in ran moments ago", () => {
    sessionStorage.setItem(GUARD_KEY, String(Date.now() - 30_000));
    render(<Harness />);
    ask({ errorCode: "step_up_required" }, "change this role");
    const dialog = screen.getByRole("dialog", { name: "Confirm it’s you" });
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "We could not confirm your sign-in",
    );
    expect(assign).not.toHaveBeenCalled();
  });

  it("forgets a sign-in attempt older than two minutes", () => {
    sessionStorage.setItem(GUARD_KEY, String(Date.now() - 3 * 60 * 1000));
    render(<Harness />);
    ask({ errorCode: "step_up_required" });
    const dialog = screen.getByRole("dialog", { name: "Confirm it’s you" });
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(dialog).toHaveTextContent("Sign in again to continue.");
  });
});
