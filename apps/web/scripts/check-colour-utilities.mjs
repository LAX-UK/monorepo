#!/usr/bin/env node
/**
 * Fail CI when a colour utility in apps/web/src names a colour that does not exist.
 *
 * Tailwind drops a utility such as `bg-lax-surface-2` or `text-staff-success` without a word when
 * no `--color-*` token backs it, so the element silently loses its colour. This check loads Bid's
 * own Tailwind design system (`src/app/globals.css`), finds every colour utility in the source the
 * same way Tailwind does, and fails on any that compiles to no CSS.
 */
import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Utility roots whose value is a colour. Width, size and style forms of these compile normally. */
export const COLOUR_UTILITY_ROOTS = new Set([
  "accent",
  "bg",
  "border",
  "border-b",
  "border-e",
  "border-l",
  "border-r",
  "border-s",
  "border-t",
  "border-x",
  "border-y",
  "caret",
  "decoration",
  "divide",
  "fill",
  "from",
  "inset-ring",
  "inset-shadow",
  "outline",
  "placeholder",
  "ring",
  "ring-offset",
  "shadow",
  "stroke",
  "text",
  "to",
  "via",
]);

/**
 * Strings Tailwind's scanner reads as colour utilities that are never used as classes: tab ids
 * ("to-pay"), prose ("a to-do list"), a hotkey helper word ("text-entry") and the KPI `trendTone`
 * prop value "accent-gold", which the kit maps to `text-accent-gold` itself.
 */
export const NOT_CLASSES = new Set(["accent-gold", "text-entry", "to-do", "to-pay"]);

/**
 * Known misses that another change removes, as `file: candidate`. An entry that no longer matches
 * is ignored, so the fix can land in any order; delete it once the fix is on main.
 */
export const PENDING_FIXES = new Set([
  // Sale-format chip: replaced by neutral tokens in the TCM-3 fix (UX audit fix plan 3.1, PR 1).
  "src/lib/sale-format-icon.tsx: text-brand-600",
]);

/**
 * The colour utilities among `candidates` that Tailwind cannot compile.
 * @param {{ parseCandidate(c: string): any[]; candidatesToCss(c: string[]): (string | null)[] }} designSystem
 * @param {Iterable<string>} candidates
 */
export function unresolvedColourUtilities(designSystem, candidates) {
  const unresolved = [];
  for (const candidate of candidates) {
    if (NOT_CLASSES.has(candidate)) continue;
    const [parsed] = designSystem.parseCandidate(candidate);
    if (parsed?.kind !== "functional" || parsed.value?.kind !== "named") continue;
    if (!COLOUR_UTILITY_ROOTS.has(parsed.root)) continue;
    if (designSystem.candidatesToCss([candidate])[0] == null) unresolved.push(candidate);
  }
  return unresolved;
}

async function sourceFiles(dir, out = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await sourceFiles(full, out);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const APP_ROOT = path.resolve(import.meta.dirname, "..");
const requireFromApp = createRequire(path.join(APP_ROOT, "package.json"));

/** Bid's Tailwind design system, built from the same stylesheet the app ships. */
export async function loadBidDesignSystem() {
  const { __unstable__loadDesignSystem } = requireFromApp("@tailwindcss/node");
  const cssPath = path.join(APP_ROOT, "src/app/globals.css");
  return __unstable__loadDesignSystem(await readFile(cssPath, "utf8"), {
    base: path.dirname(cssPath),
  });
}

async function main() {
  const { Scanner } = requireFromApp("@tailwindcss/oxide");
  const designSystem = await loadBidDesignSystem();
  const scanner = new Scanner({});
  const violations = [];

  for (const file of await sourceFiles(path.join(APP_ROOT, "src"))) {
    const content = await readFile(file, "utf8");
    const found = scanner.getCandidatesWithPositions({
      content,
      extension: path.extname(file).slice(1),
    });
    const candidates = new Set(found.map((c) => c.candidate));
    for (const candidate of unresolvedColourUtilities(designSystem, candidates)) {
      const violation = `${path.relative(APP_ROOT, file)}: ${candidate}`;
      if (!PENDING_FIXES.has(violation)) violations.push(violation);
    }
  }

  if (violations.length > 0) {
    console.error("Colour utilities with no --color-* token behind them (they render no colour):");
    for (const v of violations) console.error(`  ${v}`);
    console.error("Use a defined token, for example bg-lax-sunken or text-staff-success-fg.");
    process.exit(1);
  }
  console.log("colour utilities: ok");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
