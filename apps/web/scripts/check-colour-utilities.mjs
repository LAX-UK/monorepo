#!/usr/bin/env node
/**
 * Fail CI when a colour utility in an app's src names a colour that does not exist.
 *
 * Tailwind drops a utility such as `bg-lax-surface-2` or `text-staff-success` without a word when
 * no `--color-*` token backs it, so the element silently loses its colour. This check loads Bid's
 * own Tailwind design system (`src/app/globals.css`), finds every colour utility in the source the
 * same way Tailwind does, and fails on any that compiles to no CSS. Each app loads its own
 * `globals.css`, so the check runs for every app that has one (Bid, LAX Account, LAX Admin).
 *
 * `--no-palette` runs a second check instead: Tailwind palette scales (`slate-500`), the older
 * `brand-NNN` scale and `white`/`black` utilities may not appear outside the kit-adoption baseline
 * (scripts/kit-adoption-baseline.json), in any app. Counts may only go down. It also fails on the
 * retired gold, blue and orange accent names, in the apps' and shared packages' source and CSS.
 */
import { existsSync, readdirSync } from "node:fs";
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
 * ("to-pay"), prose ("a to-do list") and a hotkey helper word ("text-entry"). LAX Admin adds the
 * "from-zoho-*" and "to-print" tab and filter ids.
 */
export const NOT_CLASSES = new Set([
  "from-zoho-all",
  "from-zoho-decisions",
  "from-zoho-locations",
  "from-zoho-new",
  "text-entry",
  "to-do",
  "to-pay",
  "to-print",
]);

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

/**
 * Accent colours that left the palette: each product has one accent, and statuses use the shared
 * `--lax-*` tones. Covers the token, the utility and a tone name that would map to one.
 */
const RETIRED_COLOUR =
  /(?<![a-z])(?:accent-(?:gold|blue|brand|buying|selling)|lot-orange)(?![a-z])/g;

/** The retired colour names that appear in `content`. */
export function retiredColourNames(content) {
  return [...new Set(content.match(RETIRED_COLOUR) ?? [])];
}

async function sourceFiles(dir, out = [], match = /\.tsx?$/) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await sourceFiles(full, out, match);
    else if (match.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const APP_ROOT = path.resolve(import.meta.dirname, "..");
const REPO_ROOT = path.resolve(APP_ROOT, "../..");
const requireFromApp = createRequire(path.join(APP_ROOT, "package.json"));

/**
 * Apps whose `src/app/globals.css` defines the colour tokens their utilities resolve against
 * (lax.art and Shop style with their own plain CSS, so they have none). A new app with a
 * `globals.css` is picked up automatically.
 */
export function tokenApps() {
  return readdirSync(path.join(REPO_ROOT, "apps"), { withFileTypes: true })
    .filter(
      (e) =>
        e.isDirectory() && existsSync(path.join(REPO_ROOT, "apps", e.name, "src/app/globals.css")),
    )
    .map((e) => e.name)
    .sort();
}

/** An app's Tailwind design system, built from the same stylesheet the app ships. */
export async function loadDesignSystem(app = "web") {
  const { __unstable__loadDesignSystem } = requireFromApp("@tailwindcss/node");
  const cssPath = path.join(REPO_ROOT, "apps", app, "src/app/globals.css");
  return __unstable__loadDesignSystem(await readFile(cssPath, "utf8"), {
    base: path.dirname(cssPath),
  });
}

/** Bid's Tailwind design system. */
export const loadBidDesignSystem = () => loadDesignSystem("web");

/** The findings the palette mode ratchets. */
export const PALETTE_FINDINGS = ["paletteColour", "brandScale", "whiteBlack"];

/**
 * Palette findings that are above the baseline.
 * @param {Record<string, Record<string, number>>} current `{ file: { finding: count } }`
 * @param {Record<string, Record<string, number>>} baseline same shape
 * @returns {string[]} one line per file and finding that went up
 */
export function paletteRaised(current, baseline) {
  const out = [];
  for (const [file, found] of Object.entries(current)) {
    for (const key of PALETTE_FINDINGS) {
      const n = found[key] ?? 0;
      const allowed = baseline[file]?.[key] ?? 0;
      if (n > allowed) out.push(`${file}: ${key} ${allowed} -> ${n}`);
    }
  }
  return out.sort();
}

/** `file: name` for each retired colour in any app's or shared package's `src`. */
async function retiredColourUses() {
  const uses = [];
  for (const group of ["apps", "packages"]) {
    for (const entry of readdirSync(path.join(REPO_ROOT, group), { withFileTypes: true })) {
      const src = path.join(REPO_ROOT, group, entry.name, "src");
      if (!entry.isDirectory() || !existsSync(src)) continue;
      for (const file of await sourceFiles(src, [], /\.(tsx?|css)$/)) {
        for (const name of retiredColourNames(await readFile(file, "utf8"))) {
          uses.push(`${path.relative(REPO_ROOT, file)}: ${name}`);
        }
      }
    }
  }
  return uses.sort();
}

async function noPalette() {
  const retired = await retiredColourUses();
  if (retired.length > 0) {
    console.error("Retired gold, blue and orange colours are back:");
    for (const use of retired) console.error(`  ${use}`);
    console.error(
      "Use the product accent, or a status tone such as text-warning-on-surface or bg-lax-live-dot.",
    );
    process.exit(1);
  }
  const { scan } = await import("../../../scripts/check-kit-adoption.mjs");
  const baseline = JSON.parse(
    await readFile(path.join(REPO_ROOT, "scripts/kit-adoption-baseline.json"), "utf8"),
  ).files;
  const raised = paletteRaised(await scan(), baseline);
  if (raised.length > 0) {
    console.error(
      "Palette colours (slate-500, brand-600, bg-white …) are not allowed in new code:",
    );
    for (const r of raised) console.error(`  ${r}`);
    console.error(
      "Use a lax token, for example text-lax-muted, bg-lax-surface or bg-lax-danger-bg.",
    );
    process.exit(1);
  }
  console.log("palette colours: ok (none above the baseline)");
}

async function main() {
  if (process.argv.includes("--no-palette")) return noPalette();
  const { Scanner } = requireFromApp("@tailwindcss/oxide");
  const scanner = new Scanner({});
  const violations = [];

  for (const app of tokenApps()) {
    const designSystem = await loadDesignSystem(app);
    const appDir = path.join(REPO_ROOT, "apps", app);
    for (const file of await sourceFiles(path.join(appDir, "src"))) {
      const content = await readFile(file, "utf8");
      const found = scanner.getCandidatesWithPositions({
        content,
        extension: path.extname(file).slice(1),
      });
      const candidates = new Set(found.map((c) => c.candidate));
      for (const candidate of unresolvedColourUtilities(designSystem, candidates)) {
        const rel = path.relative(appDir, file);
        const violation = `${rel}: ${candidate}`;
        if (app === "web" && PENDING_FIXES.has(violation)) continue;
        violations.push(app === "web" ? violation : `apps/${app}/${violation}`);
      }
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
