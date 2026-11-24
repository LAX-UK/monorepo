import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field } from "./field.js";
import { TextArea, TextInput } from "./input.js";
import { NativeSelect } from "./native-select.js";

/**
 * One rule for required and optional fields (CSW-16): required is the default and is told to
 * screen readers with `aria-required` on every kit control; only optional fields carry a visible
 * mark, the "Optional" tag that `Field` draws.
 */
async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not lay out or paint, so contrast is checked in the browser.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

const COUNTRIES = [
  { value: "GB", label: "United Kingdom" },
  { value: "US", label: "United States" },
] as const;

function Form({ optional }: { optional: boolean }) {
  return (
    <form>
      <Field label="Name" optional={optional}>
        <TextInput />
      </Field>
      <Field label="Country" optional={optional}>
        <NativeSelect value="GB" onValueChange={() => {}} options={COUNTRIES} />
      </Field>
      <Field label="Note" optional={optional}>
        <TextArea />
      </Field>
    </form>
  );
}

const CONTROLS = [
  ["Name", "textbox"],
  ["Country", "combobox"],
  ["Note", "textbox"],
] as const;

describe("required and optional marking (CSW-16)", () => {
  it("tells screen readers every control in a required field is required", () => {
    render(<Form optional={false} />);
    for (const [name, role] of CONTROLS) {
      expect(screen.getByRole(role, { name })).toHaveAttribute("aria-required", "true");
    }
    expect(screen.queryByText("Optional")).toBeNull();
    expect(screen.queryByText("*")).toBeNull();
  });

  it("marks optional fields with the tag only, and not required", () => {
    render(<Form optional />);
    for (const [name, role] of CONTROLS) {
      const control = screen.getByRole(role, { name: `${name} Optional` });
      expect(control).not.toHaveAttribute("aria-required");
    }
    expect(screen.getAllByText("Optional")).toHaveLength(3);
  });

  it("leaves a control that sets native required to say it itself", () => {
    render(
      <Field label="Country">
        <NativeSelect required value="GB" onValueChange={() => {}} options={COUNTRIES} />
      </Field>,
    );
    const select = screen.getByRole("combobox", { name: "Country" });
    expect(select).toBeRequired();
    expect(select).not.toHaveAttribute("aria-required");
  });

  it("has no axe violations, required or optional", async () => {
    const required = render(<Form optional={false} />);
    expect(await axeViolations(required.container)).toEqual([]);
    required.unmount();
    const optional = render(<Form optional />);
    expect(await axeViolations(optional.container)).toEqual([]);
  });
});
