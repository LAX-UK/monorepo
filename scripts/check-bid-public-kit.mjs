#!/usr/bin/env node
/**
 * Bid public-site kit guard: the public folders build on `@auction/ui/lax`, not the older Button,
 * Badge, Alert, Tabs and Input. The older Button is gone from these folders and from the rest of
 * Bid's non-admin code, and may not return. Files that still use an older element are listed in
 * bid-public-kit-allowlist.json with a one-line reason each. The list can only shrink: a new use
 * fails, and so does an entry whose file no longer needs it (remove it). The rule itself lives in
 * bid-public-kit-rule.mjs.
 *
 * Uses in the newer scope (Dialog, Sheet, Skeleton … and the client, task, components and lib
 * folders) are not in the allowlist: they are accepted while kit-adoption-baseline.json lists the
 * file with an older import, and the kit-adoption ratchet stops the count from growing.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { OLDER_ELEMENTS, isNewCoverage, olderElementsImported } from "./bid-public-kit-rule.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const WEB_SRC = path.join(ROOT, "apps/web/src");
const ALLOWLIST = JSON.parse(
  await readFile(path.join(import.meta.dirname, "bid-public-kit-allowlist.json"), "utf8"),
);

async function walk(dir, out = []) {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) await walk(full, out);
    else if (/\.tsx?$/.test(ent.name)) out.push(full);
  }
  return out;
}

const used = new Set();
for (const file of await walk(WEB_SRC)) {
  const rel = path.relative(WEB_SRC, file).split(path.sep).join("/");
  for (const element of olderElementsImported(rel, await readFile(file, "utf8"))) {
    used.add(`${rel}::${element}`);
  }
}

const BASELINE = JSON.parse(
  await readFile(path.join(import.meta.dirname, "kit-adoption-baseline.json"), "utf8"),
).files;
const inBaseline = (rel) => (BASELINE[`apps/web/src/${rel}`]?.olderImport ?? 0) > 0;

const allowed = new Set(ALLOWLIST.entries);
const perElement = {};
const violations = [];
for (const key of allowed) {
  if (!ALLOWLIST.reasons?.[key]?.trim()) {
    violations.push(
      `${key}: allowlist entry has no reason — add one to "reasons" in bid-public-kit-allowlist.json`,
    );
  }
}
for (const key of used) {
  const [rel, element] = key.split("::");
  perElement[element] = (perElement[element] ?? 0) + 1;
  if (allowed.has(key)) continue;
  if (isNewCoverage(rel, element) && inBaseline(rel)) continue;
  violations.push(`${rel}: imports the older ${element} — use ${OLDER_ELEMENTS[element]}`);
}
for (const key of allowed) {
  if (!used.has(key))
    violations.push(`${key}: no longer needed — remove it from bid-public-kit-allowlist.json`);
}

if (violations.length > 0) {
  console.error("error: Bid public-site kit violations:\n");
  for (const v of violations.sort()) console.error(`  ${v}`);
  process.exit(1);
}
const total = Object.values(perElement).reduce((a, b) => a + b, 0);
console.log(`bid public kit: ok (${total} older-element imports left to migrate)`);
for (const [element, n] of Object.entries(perElement).sort())
  console.log(`  ${element}: ${n} file${n === 1 ? "" : "s"}`);
