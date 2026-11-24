import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field } from "./field.js";
import { PasswordInput } from "./password-input.js";

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not lay out or paint, so contrast is checked in the browser.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

function renderTwo() {
  return render(
    <form>
      <Field label="New password" description="At least 12 characters">
        <PasswordInput autoComplete="new-password" />
      </Field>
      <Field label="Confirm new password" error="The passwords don't match">
        <PasswordInput autoComplete="new-password" />
      </Field>
    </form>,
  );
}

describe("PasswordInput (CSW-21)", () => {
  it("is a boxed password field, labelled by its Field", () => {
    renderTwo();
    const input = screen.getByLabelText("New password");
    expect(input).toHaveAttribute("type", "password");
    expect(input).toHaveAttribute("autocomplete", "new-password");
    expect(input).toHaveAttribute("spellcheck", "false");
    expect(input).toHaveAttribute("autocapitalize", "off");
    expect(input).toHaveAccessibleDescription("At least 12 characters");
  });

  it("defaults to the current password for autofill", () => {
    render(
      <Field label="Password">
        <PasswordInput />
      </Field>,
    );
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
  });

  it("reveals each field on its own with a 44px-wide button that says what it will do", () => {
    renderTwo();
    const [first, second] = screen.getAllByRole("button", { name: "Show password" });
    expect(first).toHaveAttribute("aria-pressed", "false");
    expect(first?.className.split(" ")).toEqual(expect.arrayContaining(["w-11", "lax-target"]));
    fireEvent.click(first as HTMLElement);
    expect(screen.getByLabelText("New password")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Confirm new password")).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(second).toHaveAccessibleName("Show password");
  });

  it("keeps the Field's error on the input", () => {
    renderTwo();
    const confirm = screen.getByLabelText("Confirm new password");
    expect(confirm).toHaveAttribute("aria-invalid", "true");
    expect(confirm).toHaveAccessibleDescription(/The passwords don't match/);
  });

  it("says when Caps Lock is on, and points the field to it", () => {
    renderTwo();
    const input = screen.getByLabelText("New password");
    fireEvent.keyDown(input, { key: "A", modifierCapsLock: true });
    const note = screen.getByText("Caps Lock is on");
    expect(input.getAttribute("aria-describedby")).toContain(note.id);
    expect(input).toHaveAccessibleDescription("At least 12 characters Caps Lock is on");
    fireEvent.blur(input);
    expect(screen.queryByText("Caps Lock is on")).toBeNull();
  });

  it("disables the reveal with the field", () => {
    render(
      <Field label="Password" disabled>
        <PasswordInput />
      </Field>,
    );
    expect(screen.getByRole("button", { name: "Show password" })).toBeDisabled();
  });

  it("has no axe violations", async () => {
    const { container } = renderTwo();
    expect(await axeViolations(container)).toEqual([]);
  });
});
