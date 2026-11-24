import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Textarea } from "../components/ui/textarea.js";
import { cn } from "../lib/utils.js";
import { Field } from "./field.js";
import { TextArea, TextInput } from "./input.js";
import { NativeSelect } from "./native-select.js";
import { TokenInput } from "./token-input.js";

/**
 * Every field-box control draws its text with `text-lax-field`, which resolves to 16px on phones
 * and touch screens (field-text-resolved.test.ts), so iOS never zooms the page in (CSW-1). The
 * shared shadcn `Textarea` steps the same way with `text-base md:text-sm` (CSW-2).
 */
async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not lay out or paint; size and contrast are checked in Chromium.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

const OPTIONS = [
  { value: "gb", label: "United Kingdom" },
  { value: "fr", label: "France" },
] as const;

describe("field text size (CSW-1, CSW-2)", () => {
  it("draws the default and large text input with the field step", () => {
    const { rerender } = render(<TextInput aria-label="Email" />);
    const box = () => screen.getByLabelText("Email").parentElement as HTMLElement;
    expect(box().className).toContain("text-lax-field");
    expect(box().className).not.toContain("text-lax-14");
    rerender(<TextInput aria-label="Email" size="lg" />);
    expect(box().className).toContain("text-lax-field");
  });

  it("merges the field step as a size, so it never cancels the text colour", () => {
    expect(cn("text-lax-fg", "text-lax-field")).toBe("text-lax-fg text-lax-field");
    expect(cn("text-lax-14", "text-lax-field")).toBe("text-lax-field");
    render(<TextInput aria-label="Paddle" />);
    const box = screen.getByLabelText("Paddle").parentElement as HTMLElement;
    expect(box.className).toContain("text-lax-fg");
  });

  it("keeps the compact text input on the interface step", () => {
    render(<TextInput aria-label="Filter" size="sm" />);
    const box = screen.getByLabelText("Filter").parentElement as HTMLElement;
    expect(box.className).toContain("text-lax-ui");
  });

  it("draws the text area, select and token input with the field step", () => {
    render(
      <>
        <TextArea aria-label="Message" />
        <NativeSelect aria-label="Country" value="gb" onValueChange={() => {}} options={OPTIONS} />
        <TokenInput aria-label="Emails" value={[]} onValueChange={() => {}} />
      </>,
    );
    for (const label of ["Message", "Country"]) {
      const box = screen.getByLabelText(label).parentElement as HTMLElement;
      expect(box.className).toContain("text-lax-field");
      expect(box.className).not.toContain("text-lax-14");
    }
    const tokenBox = screen.getByLabelText("Emails").closest(".text-lax-field");
    expect(tokenBox).not.toBeNull();
  });

  it("steps the shared Textarea to 16px below md", () => {
    render(<Textarea aria-label="Note" />);
    const area = screen.getByLabelText("Note");
    expect(area.className).toContain("text-base");
    expect(area.className).toContain("md:text-sm");
    expect(area.className).not.toMatch(/(^|\s)text-sm(\s|$)/);
  });

  it("has no axe violations in a labelled form", async () => {
    const { container } = render(
      <form>
        <Field label="Email">
          <TextInput type="email" autoComplete="email" />
        </Field>
        <Field label="Country">
          <NativeSelect value="gb" onValueChange={() => {}} options={OPTIONS} />
        </Field>
        <Field label="Message">
          <TextArea />
        </Field>
      </form>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
