import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Field } from "./field.js";
import { MoneyInput } from "./money-input.js";

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not lay out or paint, so contrast is checked in the browser.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

describe("MoneyInput (CSW-12)", () => {
  it("shows a leading £ and asks phones for the decimal keypad", () => {
    render(
      <Field label="Maximum bid">
        <MoneyInput value={null} onValueChange={() => {}} placeholder="e.g. £5,000" />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Maximum bid" });
    expect(input).toHaveAttribute("inputmode", "decimal");
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveAttribute("placeholder", "e.g. £5,000");
    const box = input.parentElement as HTMLElement;
    expect(box.textContent).toBe("£");
    expect(box.querySelector("[aria-hidden]")?.textContent).toBe("£");
  });

  it.each([
    ["5,000", 500_000],
    ["£5,000", 500_000],
    ["5000", 500_000],
    ["2,500.50", 250_050],
  ])("reads %j as %i pence, so a comma never cuts the amount short", (typed, pence) => {
    const onValueChange = vi.fn();
    render(
      <Field label="Maximum bid">
        <MoneyInput value={null} onValueChange={onValueChange} />
      </Field>,
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Maximum bid" }), {
      target: { value: typed },
    });
    expect(onValueChange).toHaveBeenLastCalledWith(pence, { ok: true, pence });
  });

  it("keeps the text as typed, then tidies it on blur", () => {
    render(
      <Field label="Maximum bid">
        <MoneyInput value={null} onValueChange={() => {}} />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Maximum bid" });
    fireEvent.change(input, { target: { value: "5000" } });
    expect(input).toHaveValue("5000");
    fireEvent.blur(input);
    expect(input).toHaveValue("5,000.00");
  });

  it("tells an empty field from one that is not an amount", () => {
    const onValueChange = vi.fn();
    render(
      <Field label="Maximum bid">
        <MoneyInput value={500_000} onValueChange={onValueChange} />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Maximum bid" });
    expect(input).toHaveValue("5,000.00");
    fireEvent.change(input, { target: { value: "" } });
    expect(onValueChange).toHaveBeenLastCalledWith(null, { ok: false, reason: "empty" });
    fireEvent.change(input, { target: { value: "five" } });
    expect(onValueChange).toHaveBeenLastCalledWith(null, { ok: false, reason: "invalid" });
  });

  it("follows a new value from the form", () => {
    const { rerender } = render(
      <MoneyInput aria-label="Limit" value={100} onValueChange={() => {}} />,
    );
    rerender(<MoneyInput aria-label="Limit" value={250_000} onValueChange={() => {}} />);
    expect(screen.getByRole("textbox", { name: "Limit" })).toHaveValue("2,500.00");
  });

  it("is invalid and described by the field's error, with no axe violations", async () => {
    const { container } = render(
      <form>
        <Field
          label="Maximum bid"
          description="The most you'll let bids reach"
          error="Enter an amount."
        >
          <MoneyInput value={null} onValueChange={() => {}} />
        </Field>
      </form>,
    );
    const input = screen.getByRole("textbox", { name: "Maximum bid" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(/Enter an amount\./);
    expect(await axeViolations(container)).toEqual([]);
  });
});
