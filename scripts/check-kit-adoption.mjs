#!/usr/bin/env node
/**
 * Kit-adoption ratchet. Walks `apps/*\/src` and counts, per file, the ways code still hand-builds
 * something the LAX kit provides (see kit-adoption-rule.mjs). Counts are compared with
 * kit-adoption-baseline.json:
 *
 *  - fails when a file's count for a finding is higher than the baseline, or a file that is not in
 *    the baseline has any finding;
 *  - a count that is lower than the baseline passes and prints a hint to lower the baseline
 *    (`--strict-lower` turns the hint into a failure, for when no migration PRs are open);
 *  - `--write-baseline` rewrites the baseline from the current source. It only lowers counts and
 *    refuses to raise one; an absent baseline is created from scratch.
 */
import { existsSync } from "node:fs";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { FINDINGS, FINDING_KEYS, findingsFor } from "./kit-adoption-rule.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
export const BASELINE_PATH = path.join(import.meta.dirname, "kit-adoption-baseline.json");
const SKIP_DIRS = new Set(["node_modules", ".next", "dist", "coverage"]);

async function walk(dir, out = []) {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (!SKIP_DIRS.has(ent.name)) await walk(full, out);
    } else if (/\.tsx?$/.test(ent.name)) out.push(full);
  }
  return out;
}

/**
 * Every app under `apps/` that is a Next.js UI app (has a `src` folder and a next.config), so a
 * new UI app is covered automatically. API, worker and event services render no UI.
 */
async function appNames() {
  const out = [];
  for (const ent of await readdir(path.join(ROOT, "apps"), { withFileTypes: true })) {
    const dir = path.join(ROOT, "apps", ent.name);
    if (!ent.isDirectory() || !existsSync(path.join(dir, "src"))) continue;
    if ((await readdir(dir)).some((f) => /^next\.config\./.test(f))) out.push(ent.name);
  }
  return out.sort();
}

/** Current findings: `{ "apps/web/src/x.tsx": { brandScale: 2 } }`, sorted by path. */
export async function scan() {
  /** @type {Record<string, Record<string, number>>} */
  const result = {};
  for (const app of await appNames()) {
    const src = path.join(ROOT, "apps", app, "src");
    const files = await walk(src);
    const texts = new Map();
    for (const f of files)
      texts.set(path.relative(src, f).split(path.sep).join("/"), await readFile(f, "utf8"));
    const read = (rel) => texts.get(rel) ?? null;
    for (const [rel, text] of texts) {
      const found = findingsFor(rel, text, app, read);
      if (Object.keys(found).length > 0) result[`apps/${app}/src/${rel}`] = found;
    }
  }
  return Object.fromEntries(
    Object.keys(result)
      .sort()
      .map((file) => [
        file,
        Object.fromEntries(
          FINDING_KEYS.filter((k) => k in result[file]).map((k) => [k, result[file][k]]),
        ),
      ]),
  );
}

/**
 * Compares a scan with the baseline.
 * @returns {{ raised: string[]; lowered: string[]; total: number }}
 */
export function compare(current, baseline) {
  const raised = [];
  const lowered = [];
  let total = 0;
  for (const [file, found] of Object.entries(current)) {
    for (const [key, n] of Object.entries(found)) {
      total += n;
      const allowed = baseline[file]?.[key] ?? 0;
      if (n > allowed) {
        raised.push(
          `${file}: ${key} ${allowed} -> ${n} — ${FINDINGS[key]}${allowed === 0 ? "" : " (count went up)"}`,
        );
      }
    }
  }
  for (const [file, found] of Object.entries(baseline)) {
    for (const [key, allowed] of Object.entries(found)) {
      const n = current[file]?.[key] ?? 0;
      if (n < allowed) lowered.push(`${file}: ${key} ${allowed} -> ${n}`);
    }
  }
  return { raised, lowered, total };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const current = await scan();
  const baseline = existsSync(BASELINE_PATH)
    ? (JSON.parse(await readFile(BASELINE_PATH, "utf8")).files ?? {})
    : null;

  if (args.has("--write-baseline")) {
    if (baseline) {
      const { raised } = compare(current, baseline);
      if (raised.length > 0) {
        console.error("error: --write-baseline only lowers counts; these would go up:\n");
        for (const r of raised) console.error(`  ${r}`);
        process.exit(1);
      }
    }
    const doc = {
      note: "Kit-adoption baseline: per file, per finding, the count that is allowed today. Counts only go down. Regenerate with `node scripts/check-kit-adoption.mjs --write-baseline`.",
      files: current,
    };
    await writeFile(BASELINE_PATH, `${JSON.stringify(doc, null, 2)}\n`);
    console.log(`kit adoption: baseline written (${Object.keys(current).length} files)`);
    return;
  }

  if (!baseline) {
    console.error(
      "error: scripts/kit-adoption-baseline.json is missing — run with --write-baseline",
    );
    process.exit(1);
  }

  const { raised, lowered, total } = compare(current, baseline);
  if (raised.length > 0) {
    console.error("error: kit adoption — new findings (the baseline only goes down):\n");
    for (const r of raised) console.error(`  ${r}`);
    console.error(
      "\nBuild it with the kit instead. If the finding is a false positive, fix the detector in scripts/kit-adoption-rule.mjs.",
    );
    process.exit(1);
  }
  if (lowered.length > 0) {
    const strict = args.has("--strict-lower");
    const log = strict ? console.error : console.warn;
    log(
      `${strict ? "error" : "hint"}: ${lowered.length} count(s) are below the baseline — lower it:`,
    );
    for (const l of lowered.slice(0, 20)) log(`  ${l}`);
    if (lowered.length > 20) log(`  … and ${lowered.length - 20} more`);
    log("  run: node scripts/check-kit-adoption.mjs --write-baseline");
    if (strict) process.exit(1);
  }
  console.log(`kit adoption: ok (${total} findings left)`);
}

import { pathToFileURL } from "node:url";
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
