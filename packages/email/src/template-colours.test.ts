/**
 * Templates set no colour of their own: colour comes from the shared components, which carry the
 * dark version with it. A colour written in a template is off the palette or stays light in dark.
 * The same goes for links: one written as a bare `<a>` or `<Link>` takes the mail app's own blue,
 * so a template links through `TextLink` or a button.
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
  {
    what: "a link of its own, which belongs to TextLink or a button",
    pattern: /<(?:a|Link)(?![\w-])|import\s*\{[^}]*\bLink\b[^}]*\}\s*from\s*["']@react-email\//,
  },
];

const FILES = readdirSync(TEMPLATES, { recursive: true, encoding: "utf8" }).filter(
  (file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts"),
);

function breaks(source: string): string[] {
  return RULES.filter(({ pattern }) => pattern.test(source)).map(({ what }) => what);
}

describe("template colours and links", () => {
  it("finds what it is looking for", () => {
    expect(breaks('style={{ color: "#2563eb" }}')).toEqual(["a raw hex colour", "a colour style"]);
    expect(breaks("const a = { borderColor: 'red' };")).toEqual(["a colour style"]);
    expect(breaks("rgba(0, 0, 0, 0.5)")).toEqual(["a colour function"]);
    expect(breaks("color: COLORS.link")).toEqual([
      "the palette, which belongs to shared components",
    ]);
    const link = ["a link of its own, which belongs to TextLink or a button"];
    expect(breaks("<a href={url}>here</a>")).toEqual(link);
    expect(breaks("<Link\n  href={url}\n>")).toEqual(link);
    expect(breaks('import { Link as Anchor } from "@react-email/components";')).toEqual(link);
    expect(breaks("<TextLink href={url}><address /></TextLink>")).toEqual([]);
    expect(FILES.length).toBeGreaterThan(100);
  });

  it.each(FILES)("%s leaves both to shared components", (file) => {
    expect(breaks(readFileSync(join(TEMPLATES, file), "utf8"))).toEqual([]);
  });
});
