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

const LITERAL_CLASS =
  /(?<![\w-])(?:duration-(?:\d+|\[\d[^\]]*\])|ease-(?:in|out|in-out|linear))(?![\w-])/g;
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
      for (const match of stripComments(readFileSync(file, "utf8")).matchAll(LITERAL_CLASS)) {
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
