import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The motion doc (docs/design/motion.md) allows no literal durations or easings in components:
 * a component names a `--lax-motion-*` duration and a `--lax-ease-*` easing, or uses the bare
 * `transition-*` default, which the kit theme maps to them (TCM-20). This keeps numbers such as
 * `duration-150` and Tailwind's own `ease-out` out of the kit.
 */
const SRC = join(import.meta.dirname, "..");

const LITERAL =
  /(?<![\w-])(?:duration-(?:\d+|\[\d[^\]]*\])|ease-(?:in|out|in-out|linear))(?![\w-])/g;

/** Drops block and line comments, so prose such as "the LAX ease-out" is never a literal. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function sources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sources(full, out);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("kit motion literals", () => {
  it("names durations and easings as LAX tokens, never as numbers or Tailwind's easings", () => {
    const offenders: string[] = [];
    for (const file of sources(SRC)) {
      const path = relative(SRC, file).split(sep).join("/");
      for (const match of stripComments(readFileSync(file, "utf8")).matchAll(LITERAL)) {
        offenders.push(`${path}: ${match[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("finds a literal when one is there", () => {
    expect("transition-colors duration-150 ease-out".match(LITERAL)).toEqual([
      "duration-150",
      "ease-out",
    ]);
    expect(
      "duration-[var(--lax-motion-hover)] ease-[var(--lax-ease-out)]".match(LITERAL),
    ).toBeNull();
  });

  it("ignores the words in comments, but not in a class next to one", () => {
    const source = [
      "/** It moves over the enter duration on the LAX ease-out. */",
      "// the LAX ease-out",
      'const href = "https://example.com"; // duration-150',
      'const cls = "transition-colors duration-200"; // the LAX ease-out',
    ].join("\n");
    expect(stripComments(source).match(LITERAL)).toEqual(["duration-200"]);
  });
});

describe("the kit theme's transition default", () => {
  it("is the LAX hover duration on the LAX ease-out", () => {
    const theme = readFileSync(join(SRC, "lax/theme.css"), "utf8");
    expect(theme).toMatch(/--default-transition-duration:\s*var\(--lax-motion-hover\);/);
    expect(theme).toMatch(/--default-transition-timing-function:\s*var\(--lax-ease-out\);/);
  });
});

describe("the kit theme's duration and easing utilities", () => {
  const theme = readFileSync(join(SRC, "lax/theme.css"), "utf8");

  it("map Tailwind's numbered durations and easings to the LAX tokens", () => {
    for (const [name, token] of [
      ["--transition-duration-100", "--lax-motion-press"],
      ["--transition-duration-150", "--lax-motion-hover"],
      ["--transition-duration-200", "--lax-motion-enter"],
      ["--transition-duration-300", "--lax-motion-lift"],
      ["--transition-duration-500", "--lax-motion-reveal"],
      ["--transition-duration-700", "--lax-motion-media"],
      ["--ease-out", "--lax-ease-out"],
      ["--ease-in", "--lax-ease-in"],
      ["--ease-in-out", "--lax-ease-pulse"],
    ] as const) {
      expect(theme).toContain(`${name}: var(${token});`);
    }
  });

  it("name a utility for every motion duration and the shared easings", () => {
    for (const step of [
      "press",
      "hover",
      "enter",
      "exit",
      "fade",
      "panel",
      "panel-exit",
      "lift",
      "morph",
      "media",
      "settle",
      "reveal",
      "reveal-slow",
    ]) {
      expect(theme).toContain(`--transition-duration-lax-${step}: var(--lax-motion-${step});`);
    }
    for (const ease of ["out", "in", "emphasize", "decelerate"]) {
      expect(theme).toContain(`--ease-lax-${ease}: var(--lax-ease-${ease});`);
    }
  });
});
