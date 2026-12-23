import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HomeRoleGuide } from "../components/organisation-home/home-role-guide";
import { SaleroomOverviewTerms } from "../components/sections/saleroom/saleroom-overview-terms";
import type { SaleOverviewVM } from "../components/sections/saleroom/view-models";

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

/**
 * Compound selectors (`svg[class~="a"][class~="b"]`): every class in one run has to sit on one
 * element, so the classes of a run are returned together.
 */
function compoundRuns(css: string): string[][] {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...body.matchAll(/(?:[a-z]+)?((?:\[class~="[^"]+"\]){2,})/g)].map((m) =>
    [...(m[1] as string).matchAll(/\[class~="([^"]+)"\]/g)].map((c) => c[1] as string),
  );
}

/**
 * The whitespace-separated tokens of every string literal in a file, as a set. A class is "in use"
 * when it is a whole token of a class string, never when it is a substring of a longer class
 * (`hover:text-link` inside `hover:text-link-strong`).
 */
function classStrings(text: string): Set<string>[] {
  const strings = [...text.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => m[2] as string);
  return strings.map((value) => new Set(value.split(/\s+/).filter(Boolean)));
}

const CLASS_STRINGS = FILES.flatMap((file) => classStrings(file.text));

describe("hover sweep (hover-sweep.css)", () => {
  it("names only classes that parts still carry, as whole class tokens", () => {
    const stale = [...new Set(namedClasses(SWEEP))].filter(
      (cls) => !CLASS_STRINGS.some((tokens) => tokens.has(cls)),
    );
    expect(stale).toEqual([]);
  });

  it("matches a compound selector only if one class string carries all its classes", () => {
    const runs = compoundRuns(SWEEP);
    expect(runs.length).toBeGreaterThan(0);
    const stale = runs.filter(
      (run) => !CLASS_STRINGS.some((tokens) => run.every((c) => tokens.has(c))),
    );
    expect(stale).toEqual([]);
  });

  it("transitions only colour properties and opacity on the hover token and never a layout, shadow or filter", () => {
    const body = SWEEP.replace(/\/\*[\s\S]*?\*\//g, "");
    const properties = [...body.matchAll(/transition-property:\s*([^;]+);/g)].map((m) =>
      (m[1] as string).trim(),
    );
    expect(properties.length).toBeGreaterThan(0);
    for (const property of properties) {
      for (const name of property.split(",").map((part) => part.trim())) {
        expect([
          "color",
          "text-decoration-color",
          "background-color",
          "border-color",
          "opacity",
        ]).toContain(name);
      }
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
  const overview = { terms: "The full terms." } as unknown as SaleOverviewVM;

  it("draws the converted ones as the kit's native details, with the closed content in the page", () => {
    const rendered = {
      "home role guide": renderToStaticMarkup(
        createElement(HomeRoleGuide, { question: "What can I do?", explanation: "Bid and sell." }),
      ),
      "saleroom terms": renderToStaticMarkup(createElement(SaleroomOverviewTerms, { overview })),
    };
    const content = { "home role guide": "Bid and sell.", "saleroom terms": "The full terms." };
    for (const [name, html] of Object.entries(rendered)) {
      expect(html, name).toContain('<details data-slot="disclosure"');
      expect(html, name).toContain('data-slot="disclosure-summary"');
      expect(html, name).not.toMatch(/<details[^>]*\sopen[=\s>]/);
      expect(html, name).not.toMatch(/\shidden[=\s>]/);
      expect(html, name).toContain(content[name as keyof typeof content]);
    }
  });

  it("draws every other converted one through the kit disclosure, with no script", () => {
    for (const path of [
      "components/organisation-home/home-role-guide.tsx",
      "components/sections/saleroom/saleroom-overview-terms.tsx",
      "components/marketing/sell-journey/sell-prepare-section.tsx",
      "components/marketing/sell-journey/sell-photos-section.tsx",
      "components/dashboard/submission-wizard/steps/review-step.tsx",
    ]) {
      const text = FILES.find((file) => file.path === path)?.text ?? "";
      expect(text, path).toContain('from "@auction/ui/lax/disclosure"');
      expect(text, path).not.toMatch(/from "radix-ui"|components\/(?:collapsible|accordion)/);
    }
    for (const path of ["components/organisation-home/home-role-guide.tsx"]) {
      const text = FILES.find((file) => file.path === path)?.text ?? "";
      expect(text, path).not.toMatch(/"use client"|useState/);
    }
  });

  it("keeps no copy of the disclosure markup in the app", () => {
    const copies = FILES.filter((file) => /<details[\s>]|<summary[\s>]/.test(file.text)).map(
      (file) => file.path,
    );
    expect(copies).toEqual([]);
  });
});
