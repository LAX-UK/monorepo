import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Motion on Bid's public site and client workspace (docs/design/motion-coverage.md, PR 7): hover
 * transitions and the enter timings live in CSS, so no route draws a longer class string.
 */
const SRC = join(import.meta.dirname, "..");
const SWEEP = readFileSync(join(import.meta.dirname, "hover-sweep.css"), "utf8");

function sources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sources(full, out);
    else if (/\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const FILES = sources(SRC).map((file) => ({
  path: relative(SRC, file).split(sep).join("/"),
  text: readFileSync(file, "utf8"),
}));

/** The class a `[class~="..."]` selector names, one per match. */
function namedClasses(css: string): string[] {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...body.matchAll(/\[class~="([^"]+)"\]/g)].map((m) => m[1] as string);
}

describe("hover sweep (hover-sweep.css)", () => {
  it("names only classes that parts still carry, so a class that leaves the code leaves the list", () => {
    const stale = [...new Set(namedClasses(SWEEP))].filter(
      (cls) => !FILES.some((file) => file.text.includes(cls)),
    );
    expect(stale).toEqual([]);
  });

  it("transitions one named property on the hover token and never a layout, shadow or filter", () => {
    const body = SWEEP.replace(/\/\*[\s\S]*?\*\//g, "");
    const properties = [...body.matchAll(/transition-property:\s*([^;]+);/g)].map((m) =>
      (m[1] as string).trim(),
    );
    expect(properties.length).toBeGreaterThan(0);
    for (const property of properties) {
      expect([
        "color",
        "text-decoration-color",
        "background-color",
        "border-color",
        "opacity",
      ]).toContain(property);
    }
    expect(body).not.toMatch(/transition-duration:\s*\d/);
    expect(body).not.toMatch(
      /\btransition:\s*all\b|\bbox-shadow\b|\bfilter\b|\bwidth\b|\bheight\b/,
    );
  });

  it("sits in the components layer, below the utilities, and not on staff pages", () => {
    expect(SWEEP).toMatch(/@layer components\s*\{/);
    expect(SWEEP).toContain(':root:not(:has([data-lax-density="staff"]))');
  });
});

/**
 * Literal durations and Tailwind easings in a class (`duration-150`, `ease-out`) are gone from the
 * public site: a hover runs on the default (the hover token), an enter on `duration-lax-enter` or a
 * CSS rule. What stays is listed, with why, and the list only shrinks.
 */
const LITERAL_CLASS =
  /(?<![\w-])(?:duration-(?:\d+|\[\d[^\]]*\]|\[var\(--lax-motion-(?:hover|enter)\)\])|(?:motion-safe:)?ease-(?:in|out|in-out|linear)|ease-\[var\(--lax-ease-out\)\])(?![\w-])/g;

const KEPT_LITERALS: Record<string, string[]> = {
  // A 1s hero cross-fade between photos: an editorial reveal, not a hover or an enter.
  "components/gallery/parts/gallery-hero.tsx": ["duration-1000", "duration-1000"],
  // Lot page feedback (MC8, PR 10): the extension tint and the countdown slot.
  "components/lot-page/lot-fact.tsx": ["duration-[1200ms]"],
  "components/marketing/countdown-fade-slot.tsx": ["duration-300", "ease-out"],
};

describe("literal durations on the public site", () => {
  it("has none outside the kept list (Bid admin and its staff tools are the staff sweep)", () => {
    const found: Record<string, string[]> = {};
    for (const file of FILES) {
      if (file.path.includes("/admin/") || file.path.startsWith("app/(admin)")) continue;
      const matches = [...file.text.matchAll(LITERAL_CLASS)].map((m) => m[0]);
      if (matches.length > 0) found[file.path] = matches;
    }
    expect(found).toEqual(KEPT_LITERALS);
  });
});

describe("hand-rolled disclosures that carry their content", () => {
  it("draws the converted ones as native details, with the closed content in the page", () => {
    for (const path of [
      "components/organisation-home/home-role-guide.tsx",
      "components/sections/saleroom/saleroom-overview-terms.tsx",
      "components/ui/native-accordion.tsx",
    ]) {
      const text = FILES.find((file) => file.path === path)?.text ?? "";
      expect(text, path).toContain('data-slot="disclosure"');
      expect(text, path).toContain("<details");
      expect(text, path).not.toMatch(
        /from "radix-ui"|components\/(?:collapsible|accordion)|"use client"|useState/,
      );
    }
  });
});
