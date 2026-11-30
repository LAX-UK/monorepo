import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/marketing-header.css"), "utf8");

/** The declarations of the first rule whose selector list is exactly `selector`. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
  if (!match?.[1]) throw new Error(`no rule for ${selector}`);
  return match[1];
}

describe("the LAX logo's colour", () => {
  it("is the brand's obsidian in light and light cream in dark, not the page's text ink", () => {
    expect(rule(".lax-logo")).toMatch(/color:\s*var\(--color-brand-900\);/);
    expect(rule("html.dark .lax-logo,\nhtml.dark .lax-logo-ink")).toMatch(
      /color:\s*var\(--brand-light-cream\);/,
    );
    expect(css).not.toMatch(/\.lax-logo\s*\{[^}]*--color-on-surface/);
  });

  it("keeps the product doors' lockups on the light cream in dark", () => {
    const door = readFileSync(
      join(process.cwd(), "src/product-doors/marketing-product-door.tsx"),
      "utf8",
    );
    expect(door).toMatch(/className="lax-logo-ink[^"]*">\s*<LaxLockup/);
  });

  it("pins the product doors' lockups in light too, so they never take the text ink", () => {
    expect(rule(".lax-logo-ink")).toMatch(/color:\s*#1c170d;/);
    expect(css).not.toMatch(/\.lax-logo-ink\s*\{[^}]*--color-on-surface/);
    expect(css).not.toMatch(/\.lax-logo-ink\s*\{[^}]*currentColor/i);
  });
});
