// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const renameAccountAction = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/application/account-identity-actions.server", () => ({
  renameAccountAction: (name: string) => renameAccountAction(name),
}));

const { PersonalNameForm } = await import("./personal-name-form.client");

function renderForm() {
  render(
    <PersonalNameForm
      initialName="Ada"
      maxLength={200}
      returnTo="/account/profile"
      products="lax bid"
    />,
  );
  return screen.getByRole("textbox", { name: /Name/ });
}

async function save(value: string) {
  fireEvent.change(screen.getByRole("textbox", { name: /Name/ }), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Save name" }));
  await act(async () => {});
}

describe("PersonalNameForm feedback", () => {
  beforeEach(() => renameAccountAction.mockReset());
  afterEach(cleanup);

  it("confirms a saved name in a success status notice", async () => {
    renameAccountAction.mockResolvedValue({ status: "ok", message: "Name saved." });
    renderForm();
    await save("Ada L");
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Name saved.");
    expect(status.querySelector('[data-tone="success"]')).not.toBeNull();
  });

  it("keeps a failure on the field: invalid and described by its message", async () => {
    renameAccountAction.mockResolvedValue({ status: "error", message: "Try again." });
    renderForm();
    await save("Ada L");
    const input = screen.getByRole("textbox", { name: /Name/ });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const describedBy = input.getAttribute("aria-describedby") ?? "";
    expect(describedBy).toContain(screen.getByText("Try again.").id);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("keeps one live region mounted before and after the message", async () => {
    renameAccountAction.mockResolvedValue({ status: "ok", message: "Name saved." });
    renderForm();
    const before = screen.getByRole("status");
    expect(before.textContent).toBe("");
    await save("Ada L");
    expect(screen.getByRole("status")).toBe(before);
    expect(before.textContent).toBe("Name saved.");
  });
});
