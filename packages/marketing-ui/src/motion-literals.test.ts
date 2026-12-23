import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The marketing kit names its hover, enter and easing timings as LAX tokens
 * (docs/design/motion.md, docs/design/motion-coverage.md MC2): no `duration-150` or Tailwind
 * `ease-out` in a class, and no `150ms ease` in a transition. Reveals and one-off keyframes that
 * still carry their own timing are not hover and stay out of this guard.
 */
const SRC = import.meta.dirname;

/**
 * Enter-duration literals (`duration-200` on a chevron or a reveal) that stay as they are for now.
 * The `duration-lax-enter` utility is longer than `duration-200`, and the route JS check (MO14)
 * allows no growth on any route, so swapping them waits for a change that nets out. The list only
 * shrinks.
 */
const KNOWN_ENTER_LITERALS = new Set([
  "header/header-chrome-tone.ts",
  "marketing-footer-section.tsx",
  "marketing-list-toolbar.tsx",
  "marketing-read-more.tsx",
  "marketing-sub-nav-anchor.tsx",
]);

const LITERAL_CLASS =
  /(?<![\w-])(?:duration-(?:\d+|\[\d[^\]]*\])|ease-(?:in|out|in-out|linear))(?![\w-])/g;
/**
 * A bare `transition-*` already runs on `--lax-motion-hover` with `--lax-ease-out`, so naming either
 * in a class is redundant. The enter duration is the `duration-lax-enter` utility, which names no
 * number, so the class adds no bytes to the client bundle (MO14, theme.css).
 */
const REDUNDANT_HOVER_CLASS =
  /duration-\[var\(--lax-motion-hover\)\]|ease-\[var\(--lax-ease-out\)\]/g;
const ARBITRARY_ENTER_CLASS = /duration-\[var\(--lax-motion-enter\)\]/g;
const LITERAL_TRANSITION = /transition:[^;]*\b\d+(?:\.\d+)?m?s\b[^;]*;/g;

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function sources(dir: string, pattern: RegExp, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sources(full, pattern, out);
    else if (pattern.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("marketing kit hover and press timings", () => {
  it("has no literal duration or Tailwind easing in a class", () => {
    const offenders: string[] = [];
    for (const file of sources(SRC, /\.tsx?$/)) {
      const path = relative(SRC, file).split(sep).join("/");
      for (const match of stripComments(readFileSync(file, "utf8")).matchAll(LITERAL_CLASS)) {
        if (KNOWN_ENTER_LITERALS.has(path) && match[0] === "duration-200") continue;
        offenders.push(`${path}: ${match[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("leaves the hover duration and ease to the bare transition default", () => {
    const offenders: string[] = [];
    for (const file of sources(SRC, /\.tsx?$/)) {
      for (const match of stripComments(readFileSync(file, "utf8")).matchAll(
        REDUNDANT_HOVER_CLASS,
      )) {
        offenders.push(`${relative(SRC, file).split(sep).join("/")}: ${match[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("names the enter duration as duration-lax-enter, not an arbitrary value", () => {
    const offenders: string[] = [];
    for (const file of sources(SRC, /\.tsx?$/)) {
      for (const match of stripComments(readFileSync(file, "utf8")).matchAll(
        ARBITRARY_ENTER_CLASS,
      )) {
        offenders.push(`${relative(SRC, file).split(sep).join("/")}: ${match[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("has no literal time in a CSS transition", () => {
    const offenders: string[] = [];
    for (const file of sources(SRC, /\.css$/)) {
      for (const match of stripComments(readFileSync(file, "utf8")).matchAll(LITERAL_TRANSITION)) {
        const line = match[0].replace(/\s+/g, " ");
        // The reduced-motion override is a legitimate literal, and so is the fallback of a token
        // reference such as `var(--motion-duration-sm, 200ms)`.
        if (/0\.01ms/.test(line)) continue;
        if (!/\b\d+(?:\.\d+)?m?s\b/.test(line.replace(/var\([^)]*\)/g, ""))) continue;
        offenders.push(`${relative(SRC, file).split(sep).join("/")}: ${line}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
