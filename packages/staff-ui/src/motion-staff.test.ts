import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const here = path.dirname(new URL(import.meta.url).pathname);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(tsx?|css)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
  });
}

const files = sources(here);
const rel = (f: string) => path.relative(here, f);
const theme = readFileSync(path.join(here, "theme.css"), "utf8");

/** A row stagger, row enter animation or hand-written tab fade (docs/design/motion.md, MO11). */
const STAGGER =
  /animation-delay|transition-delay|\bdelay-\d+\b|stagger|row-enter|tab-crossfade|nth-child\([^)]*\)[^{]*\{[^}]*animation/;
/**
 * A literal duration: Tailwind `duration-150`, or a `150ms` inside an animation or transition. The
 * reduced-motion override's `0.01ms` is not a duration anyone sees, so it is the one allowed spelling.
 */
const LITERAL =
  /\bduration-\d+\b|(?:animation|transition)[^;\n]*(?<![\d.])(?!0\.01ms\b)\d+(?:\.\d+)?m?s\b/;

/**
 * Staff kit files that still carry a literal duration from before the motion tokens. The list is
 * empty: every staff duration reads a `--lax-motion-*` token (the returned-row tint's length is
 * `--lax-motion-highlight`), and nothing may join it.
 */
const KNOWN_LITERALS: string[] = [];

describe("staff kit motion (docs/design/motion.md, MO11)", () => {
  it("has no row stagger, row enter animation or local tab fade", () => {
    expect(files.filter((f) => STAGGER.test(readFileSync(f, "utf8"))).map(rel)).toEqual([]);
  });

  it("keeps the returned-row tint, colour only", () => {
    expect(theme).toMatch(/\[data-staff-returned\]\s*\{\s*animation: staff-row-returned/);
    // Its length is the highlight token (2000ms on staff pages), not a literal (MC9).
    expect(theme).toMatch(
      /\[data-staff-returned\]\s*\{\s*animation: staff-row-returned var\(--lax-motion-highlight\) var\(--lax-ease-out\);/,
    );
    expect(theme).toMatch(/--lax-motion-highlight: 2000ms;/);
    expect(theme).toMatch(/@keyframes staff-row-returned\s*\{\s*from \{\s*background-color/);
  });

  it("switches a tab's selected mark at once: no colour transition on a staff tab trigger", () => {
    expect(theme).toMatch(/\[data-staff-ui\] \[role="tab"\] \{\s*transition: none;\s*\}/);
  });

  it("collapses the sidebar without animating its width: the names that appear fade, opacity only (TCM-22)", () => {
    const shell = readFileSync(path.join(here, "shell/staff-shell.tsx"), "utf8");
    expect(shell).not.toMatch(/transition-\[width\]|transition:\s*width/);
    expect(theme).toMatch(
      /\[data-staff-nav-motion\] \[data-staff-nav-reveal\] \{\s*animation: lax-fade-in var\(--lax-motion-enter\) var\(--lax-ease-out\);\s*\}/,
    );
    const reduced = theme.slice(theme.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(
      /\[data-staff-nav-motion\] \[data-staff-nav-reveal\] \{\s*animation: none;\s*\}/,
    );
  });

  it("runs a bare transition-* in the staff scope at the staff hover token, 100ms (MC9)", () => {
    // The same selectors as the staff token block, so the portalled layers and the admin view
    // transition (outside the shell) get the staff hover duration too, not the public 150ms.
    const selectorsOf = (declaration: string) => {
      const at = theme.indexOf(declaration);
      expect(at).toBeGreaterThan(-1);
      return theme
        .slice(theme.lastIndexOf("}", at) + 1, theme.lastIndexOf("{", at))
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .trim();
    };
    const tokenSelectors = selectorsOf("--lax-motion-press: 0ms;");
    const flat = tokenSelectors.replace(/\s+/g, " ");
    expect(flat).toContain(
      ':root:has([data-lax-density="staff"]) :is([data-lax-motion], [data-sonner-toaster], [data-vaul-drawer], [data-vaul-overlay])',
    );
    expect(tokenSelectors).toContain(':root[data-view-transition="admin"]');
    expect(selectorsOf("--default-transition-duration: var(--lax-motion-hover);")).toBe(
      tokenSelectors,
    );
    expect(theme).toMatch(/--lax-motion-hover: 100ms;/);
  });

  it("leaves the hover duration to the bare transition and names enter as duration-lax-enter", () => {
    const redundant = /duration-\[var\(--lax-motion-hover\)\]|ease-\[var\(--lax-ease-out\)\]/;
    const arbitraryEnter = /duration-\[var\(--lax-motion-enter\)\]/;
    const tsx = files.filter((f) => /\.tsx?$/.test(f));
    expect(tsx.filter((f) => redundant.test(readFileSync(f, "utf8"))).map(rel)).toEqual([]);
    expect(tsx.filter((f) => arbitraryEnter.test(readFileSync(f, "utf8"))).map(rel)).toEqual([]);
  });

  it("adds no new literal duration; motion runs on the --lax-motion-* tokens", () => {
    const literal = files.filter((f) => LITERAL.test(readFileSync(f, "utf8"))).map(rel);
    expect(literal.sort()).toEqual(KNOWN_LITERALS);
  });
});
