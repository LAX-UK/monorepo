import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Hover on lax shop's links (docs/design/motion-coverage.md, MC2): the transition lives in
 * hover-sweep.css, so no route draws a longer class string (MO14).
 */
const APP = import.meta.dirname;
const SRC = join(APP, "..");
const SWEEP = readFileSync(join(APP, "hover-sweep.css"), "utf8");

function sources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sources(full, out);
    else if (/\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const FILES = sources(SRC).map((file) => ({
  path: file.slice(SRC.length + 1),
  text: readFileSync(file, "utf8"),
}));

const CLASS_STRINGS = FILES.flatMap((file) =>
  [...file.text.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)].map(
    (m) => new Set((m[2] as string).split(/\s+/).filter(Boolean)),
  ),
);

const body = SWEEP.replace(/\/\*[\s\S]*?\*\//g, "");

describe("hover sweep (hover-sweep.css)", () => {
  it("names only classes that parts still carry, as whole class tokens", () => {
    const named = [...body.matchAll(/\[class~="([^"]+)"\]/g)].map((m) => m[1] as string);
    expect(named.length).toBeGreaterThan(0);
    const stale = named.filter((cls) => !CLASS_STRINGS.some((tokens) => tokens.has(cls)));
    expect(stale).toEqual([]);
  });

  it("transitions only colour properties on the hover token and never a layout, shadow or filter", () => {
    const properties = [...body.matchAll(/transition-property:\s*([^;]+);/g)].flatMap((m) =>
      (m[1] as string).split(",").map((part) => part.trim()),
    );
    expect(properties.length).toBeGreaterThan(0);
    for (const property of properties) {
      expect(["color", "text-decoration-color", "background-color", "border-color"]).toContain(
        property,
      );
    }
    expect(body).toContain("transition-duration: var(--lax-motion-hover);");
    expect(body).toContain("transition-timing-function: var(--lax-ease-out);");
    expect(body).not.toMatch(/transition-duration:\s*\d/);
  });

  it("sits in the components layer, below the utilities", () => {
    expect(SWEEP).toMatch(/@layer components\s*\{/);
  });

  it("has no literal time in a transition of the shop stylesheets", () => {
    const css = readdirSync(APP)
      .filter((file) => file.endsWith(".css"))
      .map((file) => readFileSync(join(APP, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""));
    const literal = css.flatMap((text) => text.match(/transition:[^;]*\b\d+m?s\b[^;]*;/g) ?? []);
    expect(literal).toEqual([]);
  });
});

/**
 * Literal durations and Tailwind easings in a class (`duration-150`, `ease-out`) are gone: a hover
 * runs on the default (the hover token). Nothing stays.
 */
const LITERAL_CLASS =
  /(?<![\w-])(?:duration-(?:\d+|\[\d[^\]]*\]|\[var\(--lax-motion-(?:hover|enter)\)\])|(?:motion-safe:)?ease-(?:in|out|in-out|linear)|ease-\[var\(--lax-ease-out\)\])(?![\w-])/g;

describe("literal durations in lax shop class strings", () => {
  it("has none", () => {
    const found: Record<string, string[]> = {};
    for (const file of FILES) {
      const matches = [...file.text.matchAll(LITERAL_CLASS)].map((m) => m[0]);
      if (matches.length > 0) found[file.path] = matches;
    }
    expect(found).toEqual({});
  });
});
