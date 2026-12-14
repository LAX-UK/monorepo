import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(import.meta.dirname, "globals.css"), "utf8");
const laxSystem = readFileSync(
  path.join(import.meta.dirname, "../../../../packages/branding/public/lax-system.css"),
  "utf8",
);
const [lightRules = "", darkRules = ""] = css.split("html.dark {");

type Scheme = "light" | "dark";

/** A lax token's value in one scheme: `--lax-x: light-dark(#light, #dark)`. */
function laxToken(name: string, scheme: Scheme): string {
  const match = laxSystem.match(
    new RegExp(`${name}:\\s*light-dark\\((#[0-9a-fA-F]{6}),\\s*(#[0-9a-fA-F]{6})\\)`),
  );
  const value = scheme === "light" ? match?.[1] : match?.[2];
  if (!value) throw new Error(`${name} is not a light-dark() pair of hex values`);
  return value;
}

/**
 * The hex a token resolves to in one scheme. Dark rules override the light ones; a token Account
 * aliases to the lax system (`var(--lax-…)`) takes that token's value for the scheme.
 */
function token(scheme: Scheme, name: string): string {
  const declared = (rules: string) =>
    rules.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6}|var\\(--lax-[a-z-]+\\))`))?.[1];
  const value = (scheme === "dark" ? declared(darkRules) : undefined) ?? declared(lightRules);
  if (!value) throw new Error(`${name} is not a hex value or a lax alias`);
  return value.startsWith("var(") ? laxToken(value.slice(4, -1), scheme) : value;
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe("success text (WCAG 1.4.3)", () => {
  it.each(["light", "dark"] as const)("reaches 4.5:1 on %s surfaces", (scheme) => {
    const success = token(scheme, "--color-success");
    for (const surface of [
      "--color-surface",
      "--color-surface-container-low",
      "--color-surface-container",
    ]) {
      expect(contrast(success, token(scheme, surface))).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("Account teal on the kit primary button", () => {
  it("fills only an enabled kit primary button with the CTA colours, with hover and pressed steps", () => {
    const rule = (suffix: string) =>
      css.match(
        new RegExp(
          `:root\\[data-lax-product="account"\\]\\s*:is\\(button, a\\)\\.bg-lax-ink:not\\(:disabled, \\[aria-disabled="true"\\]\\)${suffix}\\s*\\{([^}]*)\\}`,
        ),
      )?.[1] ?? "";
    expect(rule("")).toContain("background-color: var(--color-cta-bg)");
    expect(rule("")).toContain("color: var(--color-cta-on)");
    expect(rule(":hover")).toContain("var(--color-cta-bg-hover)");
    expect(rule(":active")).toContain("var(--color-cta-bg-pressed)");
  });
});
