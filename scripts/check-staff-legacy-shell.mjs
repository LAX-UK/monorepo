#!/usr/bin/env node
/**
 * Staff legacy shell guardrails:
 * - Rejects deprecated AdminListKpiStrip / AdminListFilterSheet imports
 * - Rejects inline list-board card surfaces outside CatalogBoardCard
 * - Ratchets `@auction/ui/lax` imports in Bid admin: only the files in staff-legacy-ui-allowlist.json
 *   may have one, and an entry must go when its file stops importing it.
 * - Rejects `@auction/ui/components/*` imports in Bid admin (app/admin and components/admin) and any
 *   `@auction/ui` import in LAX Admin (apps/shop-admin): admin screens are built on
 *   `@auction/staff-ui`. The rule itself lives in staff-legacy-ui-rule.mjs.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import {
  isRatchetedAdminFile,
  laxImportViolations,
  legacyUiViolation,
} from "./staff-legacy-ui-rule.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const WEB_SRC = path.join(ROOT, "apps/web/src");
const SHOP_ADMIN_SRC = path.join(ROOT, "apps/shop-admin/src");

const DEPRECATED_PATTERNS = [
  { pattern: /AdminListKpiStrip/, message: "deprecated AdminListKpiStrip — use AdminTrendKpiBand" },
  {
    pattern: /AdminListFilterSheet/,
    message: "deprecated AdminListFilterSheet — use catalog filter controls / SplitFilterSheet",
  },
];

const BOARD_CARD_CLASS =
  "overflow-hidden rounded-shell-card border border-shell-stroke bg-surface-container-lowest shadow-[var(--shadow-rest)]";

const BOARD_CARD_ALLOWLIST = new Set([
  "components/admin/catalog/catalog-board-card.tsx",
  "components/admin/catalog/catalog-board-card.test.tsx",
  "components/admin/payouts-board/settlement-readiness-band.tsx",
]);

async function walk(dir, out = []) {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) await walk(full, out);
    else if (ent.name.endsWith(".ts") || ent.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

const files = await walk(WEB_SRC);
const violations = [];
const ratcheted = [];

for (const file of files) {
  const rel = path.relative(WEB_SRC, file);
  const text = await readFile(file, "utf8");

  for (const { pattern, message } of DEPRECATED_PATTERNS) {
    if (pattern.test(text)) {
      violations.push(`${rel}: ${message}`);
    }
  }

  if (isRatchetedAdminFile(rel)) ratcheted.push({ rel, text });
  const legacy = legacyUiViolation("web", rel, text);
  if (legacy) violations.push(`${rel}: ${legacy}`);

  if (BOARD_CARD_ALLOWLIST.has(rel)) continue;
  const isListBoard =
    /\/[^/]+-board\/(index|board)\.tsx$/.test(rel) ||
    /\/admin-(clients|staff)-board\.tsx$/.test(rel);
  if (!isListBoard) continue;
  if (text.includes(BOARD_CARD_CLASS) && !text.includes("catalogBoardCardClassName")) {
    violations.push(`${rel}: inline board card surface — use CatalogBoardCard`);
  }
}

const { allowed } = JSON.parse(
  await readFile(path.join(import.meta.dirname, "staff-legacy-ui-allowlist.json"), "utf8"),
);
for (const message of laxImportViolations(ratcheted, allowed)) violations.push(message);

for (const file of await walk(SHOP_ADMIN_SRC)) {
  const rel = path.relative(SHOP_ADMIN_SRC, file);
  const legacy = legacyUiViolation("shop-admin", rel, await readFile(file, "utf8"));
  if (legacy) violations.push(`apps/shop-admin/src/${rel}: ${legacy}`);
}

if (violations.length > 0) {
  console.error("error: staff legacy shell violations:\n");
  for (const v of violations) console.error(`  ${v}`);
  process.exit(1);
}

console.log("staff legacy shell guardrails: ok");
