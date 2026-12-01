import { describe, expect, it } from "vitest";
import { HOSTED_AUTH_STYLES as css } from "./styles.js";

/** The declarations of the first rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  if (start === -1) throw new Error(`No rule for ${selector}`);
  return css.slice(start, css.indexOf("}", start));
}

describe("hosted sign-in control details", () => {
  it("draws field focus as an outline, not a box-shadow ring", () => {
    const focus = rule(".field-input:focus-visible");
    expect(focus).toContain("outline: 2px solid var(--color-ring)");
    expect(focus).toContain("outline-offset: 2px");
    expect(focus).not.toContain("box-shadow");
  });

  it("shows disabled controls with the disabled tokens, never an opacity fade", () => {
    for (const selector of [".field-input:disabled", ".btn:disabled"]) {
      const block = rule(selector);
      expect(block).not.toContain("opacity");
      expect(block).toContain("var(--color-disabled-fg)");
      expect(block).toContain("var(--color-disabled-border)");
    }
    expect(css).toMatch(/--color-disabled-bg: #f3f3f2;/);
    expect(css).toMatch(/--color-disabled-bg: #141616;/);
  });

  it("makes the password reveal a 44px target with the control radius", () => {
    const reveal = rule(".btn-reveal");
    expect(reveal).toContain("width: var(--control-min)");
    expect(reveal).toContain("height: var(--control-min)");
    expect(reveal).toContain("border-radius: 0 var(--radius) var(--radius) 0");
    expect(css).toContain("--control-min: 2.75rem;");
    expect(css).toContain("--radius: 0.375rem;");
  });

  it("transitions fields by colour only", () => {
    expect(rule(".field-input")).toContain("transition: border-color 150ms ease;");
    expect(css).not.toMatch(/transition:[^;]*box-shadow/);
  });
});
