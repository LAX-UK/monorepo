/**
 * Templates set no colour of their own: colour comes from the shared components, which carry the
 * dark version with it. A colour written in a template is off the palette or stays light in dark.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const TEMPLATES = join(import.meta.dirname, "templates");

const RULES: ReadonlyArray<{ what: string; pattern: RegExp }> = [
  { what: "a raw hex colour", pattern: /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/i },
  { what: "a colour function", pattern: /\b(?:rgba?|hsla?)\(/i },
  { what: "the palette, which belongs to shared components", pattern: /\bCOLORS\b/ },
  {
    what: "a colour style",
    pattern: /\b(?:color|background(?:Color)?|border\w*Color)\s*:\s*["'`]/,
  },
];

const FILES = readdirSync(TEMPLATES, { recursive: true, encoding: "utf8" }).filter(
  (file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts"),
);

function breaks(source: string): string[] {
  return RULES.filter(({ pattern }) => pattern.test(source)).map(({ what }) => what);
}

describe("template colours", () => {
  it("finds what it is looking for", () => {
    expect(breaks('style={{ color: "#2563eb" }}')).toEqual(["a raw hex colour", "a colour style"]);
    expect(breaks("const a = { borderColor: 'red' };")).toEqual(["a colour style"]);
    expect(breaks("rgba(0, 0, 0, 0.5)")).toEqual(["a colour function"]);
    expect(breaks("color: COLORS.link")).toEqual([
      "the palette, which belongs to shared components",
    ]);
    expect(FILES.length).toBeGreaterThan(100);
  });

  it.each(FILES)("%s sets none", (file) => {
    expect(breaks(readFileSync(join(TEMPLATES, file), "utf8"))).toEqual([]);
  });
});
